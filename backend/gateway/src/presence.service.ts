import { Injectable } from "@nestjs/common";
import { DatabaseService, RedisService } from "@square/kernel";

const PRESENCE_TTL_MS = 70_000;
const LAST_SEEN_TTL_SECONDS = 90 * 24 * 60 * 60;

@Injectable()
export class PresenceService {
  constructor(
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
  ) {}

  async heartbeat(userId: string, sessionId: string, active: boolean): Promise<void> {
    const key = `presence:active:${userId}`;
    const now = Date.now();
    await this.redis.client.zremrangebyscore(key, "-inf", String(now));
    if (active) {
      await this.redis.client.zadd(key, String(now + PRESENCE_TTL_MS), sessionId);
      await this.redis.client.pexpire(key, PRESENCE_TTL_MS * 2);
      await this.redis.client.set(
        `presence:last-active:${userId}`,
        new Date(now).toISOString(),
        "EX",
        LAST_SEEN_TTL_SECONDS,
      );
      return;
    }

    await this.redis.client.zrem(key, sessionId);
    if ((await this.redis.client.zcard(key)) === 0) {
      const lastActive = await this.redis.client.get(`presence:last-active:${userId}`);
      await this.redis.client.set(
        `presence:last-seen:${userId}`,
        lastActive ?? new Date(now).toISOString(),
        "EX",
        LAST_SEEN_TTL_SECONDS,
      );
    }
  }

  async effectiveFor(viewerId: string | undefined, targetIds: string[]): Promise<Record<string, "online" | "offline">> {
    if (!viewerId || targetIds.length === 0) return {};
    const ids = [...new Set(targetIds)].slice(0, 100);
    const result = await this.database.pool.query<{ id: string; appear_offline: boolean }>(
      `SELECT profile.id,profile.appear_offline
       FROM users.profiles profile
       WHERE profile.id=ANY($1::text[]) AND profile.deleted_at IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM users.blocks block
           WHERE (block.blocker_id=$2 AND block.blocked_id=profile.id)
              OR (block.blocker_id=profile.id AND block.blocked_id=$2)
         )`,
      [ids, viewerId],
    );

    return Object.fromEntries(await Promise.all(result.rows.map(async (row) => {
      const key = `presence:active:${row.id}`;
      const now = Date.now();
      await this.redis.client.zremrangebyscore(key, "-inf", String(now));
      const activeSessions = await this.redis.client.zcard(key);
      if (activeSessions === 0) {
        const lastActive = await this.redis.client.get(`presence:last-active:${row.id}`);
        if (lastActive) {
          await this.redis.client.set(
            `presence:last-seen:${row.id}`,
            lastActive,
            "EX",
            LAST_SEEN_TTL_SECONDS,
          );
        }
      }
      return [row.id, !row.appear_offline && activeSessions > 0 ? "online" : "offline"] as const;
    })));
  }
}
