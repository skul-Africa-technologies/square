import { randomUUID } from "node:crypto";
import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from "@nestjs/common";
import { ApiException, DatabaseService, RedisService } from "@square/kernel";
import type { PoolClient } from "pg";

export const RULE_CATEGORIES = ["conduct", "content", "promotion", "safety", "other"] as const;
export const REPORT_REASONS = ["spam", "harassment", "scam", "off_topic", "inappropriate", "other"] as const;
export type RuleCategory = (typeof RULE_CATEGORIES)[number];
export type ReportReason = (typeof REPORT_REASONS)[number];

export type ActiveRestriction = {
  restriction: "timeout" | "banned";
  expiresAt: string | null;
  reason: string;
  actionId: string | null;
};

const RESTRICTION_CACHE_SECONDS = 60;

/** Remove control characters and clamp user text before it is stored or shown. */
export function cleanText(value: string, max: number): string {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/\r\n/g, "\n")
    .trim()
    .slice(0, max);
}

@Injectable()
export class ClusterModerationService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ClusterModerationService.name);
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
  ) {}

  onApplicationBootstrap(): void {
    this.timer = setTimeout(() => void this.cleanup(), 30_000);
  }

  onApplicationShutdown(): void {
    if (this.timer) clearTimeout(this.timer);
  }

  private cacheKey(communityId: string, userId: string) {
    return `clustermod:restriction:${communityId}:${userId}`;
  }

  /**
   * Single indexed lookup. Expiry is compared at check time, so no job is required
   * for enforcement. The result is cached for 60 seconds and cleared on every change.
   */
  async restrictionFor(communityId: string, userId: string): Promise<ActiveRestriction | null> {
    const key = this.cacheKey(communityId, userId);
    try {
      const cached = await this.redis.client.get(key);
      if (cached !== null) return cached === "none" ? null : JSON.parse(cached) as ActiveRestriction;
    } catch {
      // Cache trouble must never block moderation checks.
    }
    const result = await this.database.pool.query<{
      restriction: "timeout" | "banned";
      expires_at: Date | null;
      reason: string;
      source_action_id: string | null;
    }>(
      `SELECT restriction,expires_at,reason,source_action_id
       FROM communities.member_restrictions
       WHERE community_id=$1 AND user_id=$2
         AND restriction IN ('timeout','banned')
         AND (expires_at IS NULL OR expires_at>now())
       ORDER BY CASE WHEN restriction='banned' THEN 0 ELSE 1 END, expires_at NULLS LAST
       LIMIT 1`,
      [communityId, userId],
    );
    const row = result.rows[0];
    const value: ActiveRestriction | null = row
      ? {
          restriction: row.restriction,
          expiresAt: row.expires_at ? row.expires_at.toISOString() : null,
          reason: row.reason ?? "",
          actionId: row.source_action_id ?? null,
        }
      : null;
    try {
      await this.redis.client.set(key, value ? JSON.stringify(value) : "none", "EX", RESTRICTION_CACHE_SECONDS);
    } catch {
      // Ignore cache writes.
    }
    return value;
  }

  async invalidateRestriction(communityId: string, userId: string): Promise<void> {
    try {
      await this.redis.client.del(this.cacheKey(communityId, userId));
    } catch {
      // Ignore cache deletes.
    }
  }

  async assertCanInteract(communityId: string, userId: string): Promise<void> {
    const restriction = await this.restrictionFor(communityId, userId);
    if (!restriction) return;
    if (restriction.restriction === "banned") {
      throw new ApiException(403, "MEMBER_RESTRICTED", "You were banned from this cluster", null, undefined, {
        restriction: "banned",
        expiresAt: null,
        reason: restriction.reason || null,
      });
    }
    throw new ApiException(
      403,
      "MEMBER_RESTRICTED",
      restriction.expiresAt
        ? `You can't send messages in this cluster until ${new Date(restriction.expiresAt).toISOString()}`
        : "You can't send messages in this cluster",
      null,
      undefined,
      {
        restriction: "timeout",
        expiresAt: restriction.expiresAt,
        reason: restriction.reason || null,
      },
    );
  }

  async notify(input: {
    userId: string;
    communityId?: string | null;
    kind: string;
    title: string;
    body?: string;
    data?: Record<string, unknown>;
    dedupeKey?: string;
    safetyCritical?: boolean;
  }): Promise<void> {
    if (input.communityId && !input.safetyCritical) {
      const preference = await this.database.pool.query<{ value: string }>(
        "SELECT value FROM notifications.community_preferences WHERE community_id=$1 AND user_id=$2",
        [input.communityId, input.userId],
      );
      if (preference.rows[0]?.value === "none") return;
    }
    await this.database.pool.query(
      `INSERT INTO notifications.notices (id,user_id,community_id,kind,title,body,data,dedupe_key)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)
       ON CONFLICT DO NOTHING`,
      [
        randomUUID(),
        input.userId,
        input.communityId ?? null,
        input.kind,
        cleanText(input.title, 160),
        cleanText(input.body ?? "", 1000),
        JSON.stringify(input.data ?? {}),
        input.dedupeKey ?? null,
      ],
    );
  }

  async audit(
    client: Pick<PoolClient, "query">,
    input: {
      communityId: string;
      actorId: string;
      action: string;
      targetKind: string;
      targetId: string;
      targetUserId?: string | null;
      metadata?: Record<string, unknown>;
      before?: unknown;
      after?: unknown;
    },
  ): Promise<void> {
    const metadata = {
      ...(input.metadata ?? {}),
      ...(input.before !== undefined ? { before: input.before } : {}),
      ...(input.after !== undefined ? { after: input.after } : {}),
    };
    await client.query(
      `INSERT INTO moderation.community_audit_log
         (id,community_id,actor_id,action,target_kind,target_id,target_user_id,metadata)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
      [
        randomUUID(),
        input.communityId,
        input.actorId,
        input.action,
        input.targetKind,
        input.targetId,
        input.targetUserId ?? null,
        JSON.stringify(metadata),
      ],
    );
  }

  private async cleanup(): Promise<void> {
    try {
      await this.database.pool.query(
        `DELETE FROM communities.member_restrictions
         WHERE restriction='timeout' AND expires_at IS NOT NULL AND expires_at < now() - interval '1 day'`,
      );
      // Report snapshots are retained for 90 days, then cleared. The report row stays.
      await this.database.pool.query(
        `UPDATE moderation.reports SET snapshot='{}'::jsonb
         WHERE snapshot <> '{}'::jsonb AND created_at < now() - interval '90 days'`,
      );
    } catch (error) {
      this.logger.error("Cluster moderation cleanup failed", error instanceof Error ? error.stack : undefined);
    } finally {
      this.timer = setTimeout(() => void this.cleanup(), 60 * 60_000);
    }
  }
}
