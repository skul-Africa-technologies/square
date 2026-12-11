import { randomUUID } from "node:crypto";
import { Body, Controller, Get, Headers, Param, Post, Put, Query, Req } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { AuthenticatedUser } from "@square/kernel";
import { ApiException, DatabaseService, RedisRateLimiter, RedisService } from "@square/kernel";
import { z } from "zod";
import { ClusterGovernanceService, LADDER_ACTIONS } from "./cluster-governance.service";
import { ClusterModerationService, cleanText } from "./cluster-moderation.service";

type ClusterRequest = FastifyRequest & { user?: AuthenticatedUser };

const APPEALABLE_ACTIONS = ["hide", "warn", "restrict", "remove", "ban"] as const;

const appealSubmitSchema = z.object({
  reason: z.string().trim().min(1).max(500),
  supportingText: z.string().max(2000).optional(),
}).strict();
const appealDecisionSchema = z.object({
  decision: z.enum(["accept", "reject"]),
  explanation: z.string().trim().min(1).max(300),
  idempotencyKey: z.string().min(1).max(128).optional(),
}).strict();
const ladderStepSchema = z.object({
  count: z.number().int().min(1).max(50),
  action: z.enum(LADDER_ACTIONS),
  durationHours: z.number().int().min(1).max(720).optional(),
  message: z.string().max(200).optional(),
}).strict();
const ladderSchema = z.object({
  windowDays: z.number().int().min(7).max(90),
  steps: z.array(ladderStepSchema).min(1).max(5),
  notifyMembers: z.boolean().optional(),
}).strict();

function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const parsed = schema.safeParse(body ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ApiException(400, "validation_failed", issue?.message ?? "Invalid request", issue?.path.join(".") || null);
  }
  return parsed.data;
}

function iso(value: unknown): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

function encodeCursor(createdAt: unknown, id: unknown): string {
  return Buffer.from(`${iso(createdAt)}|${String(id)}`).toString("base64url");
}

function decodeCursor(value: string | undefined): { createdAt: string; id: string } | null {
  if (!value) return null;
  try {
    const [createdAt, id] = Buffer.from(value, "base64url").toString("utf8").split("|");
    if (!createdAt || !id) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}

function normaliseSteps(steps: z.infer<typeof ladderStepSchema>[]) {
  const sorted = [...steps].sort((a, b) => a.count - b.count);
  for (let index = 1; index < sorted.length; index += 1) {
    if (sorted[index].count <= sorted[index - 1].count) {
      throw new ApiException(400, "validation_failed", "Each step needs a higher count than the one before it", "steps");
    }
  }
  return sorted.map(step => ({
    count: step.count,
    action: step.action,
    ...(step.action === "restrict" ? { durationHours: step.durationHours ?? 24 } : {}),
    ...(step.message ? { message: cleanText(step.message, 200) } : {}),
  }));
}

@Controller()
export class ClusterGovernanceController {
  constructor(
    private readonly database: DatabaseService,
    private readonly moderation: ClusterModerationService,
    private readonly governance: ClusterGovernanceService,
    private readonly rateLimiter: RedisRateLimiter,
    private readonly redis: RedisService,
  ) {}

  private userId(request: ClusterRequest): string {
    if (!request.user?.id) throw new ApiException(401, "unauthenticated", "Sign in to continue");
    return request.user.id;
  }

  private async membership(slug: string, userId: string): Promise<{ communityId: string; role: "owner" | "admin" | "member" | null }> {
    const result = await this.database.pool.query<{ id: string; role: "owner" | "admin" | "member" | null }>(
      `SELECT community.id,membership.role
       FROM communities.communities community
       LEFT JOIN communities.memberships membership
         ON membership.community_id=community.id AND membership.user_id=$2
       WHERE (community.slug=$1 OR community.id=$1) AND community.deleted_at IS NULL`,
      [slug, userId],
    );
    const row = result.rows[0];
    if (!row) throw new ApiException(404, "not_found", "Cluster not found");
    return { communityId: row.id, role: row.role };
  }

  private async requireAdmin(slug: string, userId: string): Promise<string> {
    const membership = await this.membership(slug, userId);
    if (membership.role !== "owner" && membership.role !== "admin") {
      throw new ApiException(403, "community_forbidden", "Admin access is required");
    }
    return membership.communityId;
  }

  // ---------------------------------------------------------------------------
  // Member appeals. These do not require cluster membership: a banned member
  // must still be able to read the sanction notice and appeal it.
  // ---------------------------------------------------------------------------

  @Get("appeals/:actionId")
  async memberAppeal(@Param("actionId") actionId: string, @Req() request: ClusterRequest) {
    const userId = this.userId(request);
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT action.id,action.action,action.reason,action.created_at,action.expires_at,action.revoked_at,
              community.name AS community_name,community.slug AS community_slug,
              rule.title AS rule_title,rule.version AS rule_version,
              appeal.id AS appeal_id,appeal.status AS appeal_status,appeal.reason AS appeal_reason,
              appeal.supporting_text,appeal.decision_explanation,appeal.created_at AS appeal_created_at,
              appeal.decided_at
       FROM moderation.actions action
       JOIN communities.communities community ON community.id=action.community_id
       LEFT JOIN communities.rules rule ON rule.id=action.rule_id
       LEFT JOIN moderation.appeals appeal ON appeal.action_id=action.id
       WHERE action.id=$1 AND action.target_user_id=$2 AND action.action=ANY($3::text[])
       LIMIT 1`,
      [actionId, userId, APPEALABLE_ACTIONS],
    );
    const row = result.rows[0];
    if (!row) throw new ApiException(404, "not_found", "Sanction not found");
    const createdAt = iso(row.created_at);
    const appealableUntil = createdAt ? new Date(new Date(createdAt).getTime() + 14 * 86_400_000).toISOString() : null;
    return {
      sanction: {
        id: String(row.id),
        action: String(row.action),
        reason: String(row.reason ?? ""),
        communityName: String(row.community_name ?? ""),
        communitySlug: row.community_slug ? String(row.community_slug) : null,
        ruleTitle: row.rule_title ? String(row.rule_title) : null,
        ruleVersion: row.rule_version === null ? null : Number(row.rule_version),
        createdAt,
        expiresAt: iso(row.expires_at),
        revokedAt: iso(row.revoked_at),
        appealableUntil,
      },
      appeal: row.appeal_id
        ? {
            id: String(row.appeal_id),
            status: String(row.appeal_status),
            reason: String(row.appeal_reason ?? ""),
            supportingText: String(row.supporting_text ?? ""),
            decisionExplanation: row.decision_explanation ? String(row.decision_explanation) : null,
            createdAt: iso(row.appeal_created_at),
            decidedAt: iso(row.decided_at),
          }
        : null,
    };
  }

  @Post("appeals/:actionId")
  async submitAppeal(
    @Param("actionId") actionId: string,
    @Req() request: ClusterRequest,
    @Body() body: unknown,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    const userId = this.userId(request);
    const input = parseBody(appealSubmitSchema, body);
    const key = idempotencyKey?.slice(0, 128) ?? null;
    const limited = await this.rateLimiter.consume("appeal-submit", userId, { limit: 3, windowMs: 24 * 60 * 60_000 });
    if (!limited.allowed) {
      throw new ApiException(429, "rate_limited", "You can submit 3 appeals per day. Try again later.", null, Math.ceil(limited.retryAfterMs / 1000));
    }
    const appealId = randomUUID();
    const result = await this.database.transaction(async client => {
      const action = await client.query<{
        id: string;
        community_id: string;
        user_id: string;
        action: string;
        created_at: Date;
        revoked_at: Date | null;
      }>(
        `SELECT id,community_id,target_user_id AS user_id,action,created_at,revoked_at
         FROM moderation.actions WHERE id=$1 FOR UPDATE`,
        [actionId],
      );
      const row = action.rows[0];
      if (!row || row.user_id !== userId) throw new ApiException(404, "not_found", "Sanction not found");
      if (!(APPEALABLE_ACTIONS as readonly string[]).includes(row.action)) {
        throw new ApiException(400, "validation_failed", "This action cannot be appealed");
      }
      if (row.revoked_at) throw new ApiException(409, "appeal_not_available", "This sanction was already lifted");
      if (Date.now() - row.created_at.getTime() > 14 * 86_400_000) {
        throw new ApiException(409, "appeal_window_closed", "The 14-day appeal window has closed");
      }
      const existing = await client.query<{ id: string }>(
        "SELECT id FROM moderation.appeals WHERE action_id=$1",
        [actionId],
      );
      if (existing.rows[0]) throw new ApiException(409, "appeal_exists", "You already appealed this sanction");
      try {
        await client.query(
          `INSERT INTO moderation.appeals
             (id,community_id,action_id,user_id,reason,supporting_text,idempotency_key)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [
            appealId,
            row.community_id,
            actionId,
            userId,
            cleanText(input.reason, 500),
            cleanText(input.supportingText ?? "", 2000),
            key,
          ],
        );
      } catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === "23505") {
          throw new ApiException(409, "appeal_exists", "You already appealed this sanction");
        }
        throw error;
      }
      await this.moderation.audit(client, {
        communityId: row.community_id,
        actorId: userId,
        action: "appeal.submitted",
        targetKind: "appeal",
        targetId: appealId,
        targetUserId: userId,
        metadata: { actionId, action: row.action },
      });
      const staff = await client.query<{ user_id: string }>(
        `SELECT user_id FROM communities.memberships
         WHERE community_id=$1 AND role IN ('owner','admin') AND user_id<>$2`,
        [row.community_id, userId],
      );
      for (const member of staff.rows) {
        await this.moderation.notify({
          userId: member.user_id,
          communityId: row.community_id,
          kind: "appeal.submitted",
          title: "A member appealed a sanction",
          body: "Open Moderation to review the appeal.",
          data: { appealId },
          dedupeKey: `appeal-staff:${appealId}:${member.user_id}`,
        });
      }
      return { id: appealId, communityId: row.community_id };
    });
    return { id: result.id, status: "submitted" };
  }

  @Post("appeals/:appealId/withdraw")
  async withdrawAppeal(@Param("appealId") appealId: string, @Req() request: ClusterRequest) {
    const userId = this.userId(request);
    return this.database.transaction(async client => {
      const locked = await client.query<{ id: string; community_id: string; action_id: string; status: string }>(
        "SELECT id,community_id,action_id,status FROM moderation.appeals WHERE id=$1 AND user_id=$2 FOR UPDATE",
        [appealId, userId],
      );
      const appeal = locked.rows[0];
      if (!appeal) throw new ApiException(404, "not_found", "Appeal not found");
      if (appeal.status === "withdrawn") return { ok: true, status: "withdrawn" };
      if (appeal.status !== "submitted" && appeal.status !== "under_review") {
        throw new ApiException(409, "appeal_decided", "This appeal is already decided");
      }
      await client.query(
        "UPDATE moderation.appeals SET status='withdrawn',updated_at=now() WHERE id=$1",
        [appealId],
      );
      await this.moderation.audit(client, {
        communityId: appeal.community_id,
        actorId: userId,
        action: "appeal.withdrawn",
        targetKind: "appeal",
        targetId: appealId,
        targetUserId: userId,
        metadata: { actionId: appeal.action_id },
      });
      return { ok: true, status: "withdrawn" };
    });
  }

  // ---------------------------------------------------------------------------
  // Review queue (owner and admins only)
  // ---------------------------------------------------------------------------

  @Get("communities/:slug/appeals")
  async listAppeals(
    @Param("slug") slug: string,
    @Req() request: ClusterRequest,
    @Query("status") statusValue?: string,
    @Query("cursor") cursorValue?: string,
  ) {
    const userId = this.userId(request);
    const communityId = await this.requireAdmin(slug, userId);
    const status = statusValue === "decided" || statusValue === "all" ? statusValue : "open";
    const isOwner = (await this.membership(slug, userId)).role === "owner";
    const cursor = decodeCursor(cursorValue);
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT appeal.id,appeal.status,appeal.reason,appeal.created_at,appeal.decided_at,
              appeal.reviewer_id,appeal.user_id,
              target.username AS member_username,
              action.id AS action_id,action.action,action.reason AS action_reason,
              action.actor_id,actor.username AS action_actor_username,
              reviewer.username AS reviewer_username
       FROM moderation.appeals appeal
       JOIN moderation.actions action ON action.id=appeal.action_id
       JOIN users.profiles target ON target.id=appeal.user_id
       JOIN users.profiles actor ON actor.id=action.actor_id
       LEFT JOIN users.profiles reviewer ON reviewer.id=appeal.reviewer_id
       WHERE appeal.community_id=$1
         AND ($2='all'
           OR $2='open' AND appeal.status IN ('submitted','under_review')
           OR $2='decided' AND appeal.status IN ('accepted','rejected','withdrawn'))
         AND ($3::timestamptz IS NULL OR (appeal.created_at,appeal.id) < ($3::timestamptz,$4::text))
       ORDER BY appeal.created_at DESC,appeal.id DESC LIMIT 51`,
      [communityId, status, cursor?.createdAt ?? null, cursor?.id ?? ""],
    );
    const items = result.rows.slice(0, 50).map(row => ({
      id: String(row.id),
      status: String(row.status),
      reason: String(row.reason ?? ""),
      createdAt: iso(row.created_at),
      decidedAt: iso(row.decided_at),
      member: { id: String(row.user_id), username: String(row.member_username ?? "") },
      action: {
        id: String(row.action_id),
        action: String(row.action),
        reason: String(row.action_reason ?? ""),
        actorId: String(row.actor_id),
        actorUsername: String(row.action_actor_username ?? ""),
      },
      reviewer: row.reviewer_id
        ? { id: String(row.reviewer_id), username: String(row.reviewer_username ?? "") }
        : null,
      canReview:
        (row.status === "submitted" || row.status === "under_review") &&
        (String(row.actor_id) !== userId || isOwner),
    }));
    const last = result.rows[49];
    return { items, nextCursor: result.rows.length > 50 && last ? encodeCursor(last.created_at, last.id) : null };
  }

  @Get("communities/:slug/appeals/:id")
  async appealCase(@Param("slug") slug: string, @Param("id") appealId: string, @Req() request: ClusterRequest) {
    const userId = this.userId(request);
    const communityId = await this.requireAdmin(slug, userId);
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT appeal.*,action.action,action.reason AS action_reason,action.created_at AS action_created_at,
              action.expires_at AS action_expires_at,action.report_id,action.rule_id,action.rule_version,
              action.actor_id,actor.username AS action_actor_username,
              target.username AS member_username,
              reviewer.username AS reviewer_username,
              rule.title AS rule_title,rule.severity,
              report.snapshot,report.target_kind AS report_target_kind,report.target_id AS report_target_id
       FROM moderation.appeals appeal
       JOIN moderation.actions action ON action.id=appeal.action_id
       JOIN users.profiles target ON target.id=appeal.user_id
       JOIN users.profiles actor ON actor.id=action.actor_id
       LEFT JOIN users.profiles reviewer ON reviewer.id=appeal.reviewer_id
       LEFT JOIN communities.rules rule ON rule.id=action.rule_id
       LEFT JOIN moderation.reports report ON report.id=action.report_id
       WHERE appeal.id=$1 AND appeal.community_id=$2`,
      [appealId, communityId],
    );
    const row = result.rows[0];
    if (!row) throw new ApiException(404, "not_found", "Appeal not found");
    const history = await this.database.pool.query<Record<string, unknown>>(
      `SELECT action.id,action.action,action.reason,action.created_at,action.expires_at,
              actor.username AS actor_username
       FROM moderation.actions action JOIN users.profiles actor ON actor.id=action.actor_id
       WHERE action.community_id=$1 AND action.target_user_id=$2
       ORDER BY action.created_at DESC,action.id DESC LIMIT 10`,
      [communityId, row.user_id],
    );
    const violations = await this.database.pool.query<Record<string, unknown>>(
      `SELECT violation.id,violation.status,violation.detection_method,violation.created_at,
              violation.rule_version,violation.evidence,rule.title AS rule_title,rule.severity
       FROM moderation.violations violation
       LEFT JOIN communities.rules rule ON rule.id=violation.rule_id
       WHERE violation.community_id=$1 AND violation.user_id=$2
       ORDER BY violation.created_at DESC,violation.id DESC LIMIT 20`,
      [communityId, row.user_id],
    );
    const originalActor = String(row.actor_id);
    const isOwner = (await this.membership(slug, userId)).role === "owner";
    const decided = !["submitted", "under_review"].includes(String(row.status));
    return {
      id: String(row.id),
      status: String(row.status),
      reason: String(row.reason ?? ""),
      supportingText: String(row.supporting_text ?? ""),
      decisionExplanation: row.decision_explanation ? String(row.decision_explanation) : null,
      createdAt: iso(row.created_at),
      decidedAt: iso(row.decided_at),
      member: { id: String(row.user_id), username: String(row.member_username ?? "") },
      action: {
        id: String(row.action_id),
        action: String(row.action),
        reason: String(row.action_reason ?? ""),
        actorId: originalActor,
        actorUsername: String(row.action_actor_username ?? ""),
        createdAt: iso(row.action_created_at),
        expiresAt: iso(row.action_expires_at),
      },
      rule: row.rule_id
        ? {
            id: String(row.rule_id),
            title: String(row.rule_title ?? ""),
            version: row.rule_version === null ? null : Number(row.rule_version),
            severity: row.severity ? String(row.severity) : null,
          }
        : null,
      evidence: row.rule_id || row.report_id ? row.snapshot ?? {} : {},
      history: history.rows.map(item => ({
        id: String(item.id),
        action: String(item.action),
        reason: String(item.reason ?? ""),
        createdAt: iso(item.created_at),
        expiresAt: iso(item.expires_at),
        actorUsername: String(item.actor_username ?? ""),
      })),
      violations: violations.rows.map(item => ({
        id: String(item.id),
        status: String(item.status),
        detectionMethod: String(item.detection_method),
        createdAt: iso(item.created_at),
        ruleTitle: item.rule_title ? String(item.rule_title) : null,
        severity: item.severity ? String(item.severity) : null,
        ruleVersion: item.rule_version === null ? null : Number(item.rule_version),
      })),
      reviewer: row.reviewer_id
        ? { id: String(row.reviewer_id), username: String(row.reviewer_username ?? "") }
        : null,
      canReview: !decided && (isOwner || originalActor !== userId),
      reviewBlockedReason:
        !decided && !isOwner && originalActor === userId
          ? "Another owner or admin must review a decision you made."
          : null,
    };
  }

  @Post("communities/:slug/appeals/:id/claim")
  async claimAppeal(@Param("slug") slug: string, @Param("id") appealId: string, @Req() request: ClusterRequest) {
    const userId = this.userId(request);
    const communityId = await this.requireAdmin(slug, userId);
    return this.database.transaction(async client => {
      const locked = await client.query<{ id: string; status: string; reviewer_id: string | null }>(
        "SELECT id,status,reviewer_id FROM moderation.appeals WHERE id=$1 AND community_id=$2 FOR UPDATE",
        [appealId, communityId],
      );
      const appeal = locked.rows[0];
      if (!appeal) throw new ApiException(404, "not_found", "Appeal not found");
      if (appeal.status !== "submitted" && appeal.status !== "under_review") {
        throw new ApiException(409, "appeal_decided", "This appeal is already decided");
      }
      if (appeal.reviewer_id && appeal.reviewer_id !== userId) {
        throw new ApiException(409, "appeal_assigned", "Another reviewer already has this appeal");
      }
      await client.query(
        "UPDATE moderation.appeals SET reviewer_id=$1,status='under_review',updated_at=now() WHERE id=$2",
        [userId, appealId],
      );
      await this.moderation.audit(client, {
        communityId,
        actorId: userId,
        action: "appeal.assignment",
        targetKind: "appeal",
        targetId: appealId,
        after: { reviewerId: userId },
      });
      await this.moderation.notify({
        userId,
        communityId,
        kind: "appeal.assigned",
        title: "You were assigned an appeal",
        body: "Review the case and decide it.",
        data: { appealId },
        dedupeKey: `appeal-assigned:${appealId}:${userId}`,
      });
      return { ok: true, status: "under_review" };
    });
  }

  @Post("communities/:slug/appeals/:id/decision")
  async decideAppeal(
    @Param("slug") slug: string,
    @Param("id") appealId: string,
    @Req() request: ClusterRequest,
    @Body() body: unknown,
  ) {
    const userId = this.userId(request);
    const input = parseBody(appealDecisionSchema, body);
    const membership = await this.membership(slug, userId);
    if (membership.role !== "owner" && membership.role !== "admin") {
      throw new ApiException(403, "community_forbidden", "Admin access is required");
    }
    const communityId = membership.communityId;
    const decisionKey = input.idempotencyKey?.slice(0, 128) ?? null;
    const outcome = await this.database.transaction(async client => {
      const locked = await client.query<Record<string, unknown>>(
        `SELECT appeal.*,action.action,action.actor_id,action.report_id,action.expires_at,
                action.target_user_id,action.rule_id,action.rule_version
         FROM moderation.appeals appeal
         JOIN moderation.actions action ON action.id=appeal.action_id
         WHERE appeal.id=$1 AND appeal.community_id=$2
         FOR UPDATE OF appeal`,
        [appealId, communityId],
      );
      const appeal = locked.rows[0];
      if (!appeal) throw new ApiException(404, "not_found", "Appeal not found");
      if (appeal.status === "accepted" || appeal.status === "rejected" || appeal.status === "withdrawn") {
        return { duplicate: true, status: String(appeal.status), explanation: String(appeal.decision_explanation ?? "") };
      }
      if (decisionKey) {
        const previous = await client.query<{ id: string; status: string; decision_explanation: string }>(
          "SELECT id,status,decision_explanation FROM moderation.appeals WHERE decision_key=$1 LIMIT 1",
          [decisionKey],
        );
        if (previous.rows[0]) {
          return { duplicate: true, status: previous.rows[0].status, explanation: previous.rows[0].decision_explanation };
        }
      }
      const originalActor = String(appeal.actor_id);
      if (membership.role === "admin" && originalActor === userId) {
        throw new ApiException(403, "review_conflict", "Another owner or admin must review this appeal");
      }
      if (String(appeal.target_user_id) === userId) {
        throw new ApiException(403, "community_forbidden", "You cannot review your own appeal");
      }
      const explanation = cleanText(input.explanation, 300);
      const accepted = input.decision === "accept";
      const action = String(appeal.action);
      const targetUserId = String(appeal.target_user_id);

      if (accepted) {
        await client.query(
          "UPDATE moderation.actions SET revoked_at=now(),revoked_by=$1 WHERE id=$2",
          [userId, appeal.action_id],
        );
        if (action === "restrict" || action === "ban") {
          await client.query(
            `DELETE FROM communities.member_restrictions
             WHERE community_id=$1 AND user_id=$2
               AND (source_action_id=$3
                 OR (source_action_id IS NULL AND restriction=$4))`,
            [communityId, targetUserId, appeal.action_id, action === "ban" ? "banned" : "timeout"],
          );
        }
        if (action === "ban" || action === "remove") {
          const restored = await client.query(
            `INSERT INTO communities.memberships (community_id,user_id,role)
             VALUES ($1,$2,'member') ON CONFLICT (community_id,user_id) DO NOTHING RETURNING 1`,
            [communityId, targetUserId],
          );
          if (restored.rowCount) {
            await client.query(
              "UPDATE communities.communities SET member_count=member_count+1 WHERE id=$1",
              [communityId],
            );
          }
        }
        if (action === "hide" && appeal.report_id) {
          const report = await client.query<{ target_kind: string; target_id: string }>(
            "SELECT target_kind,target_id FROM moderation.reports WHERE id=$1 AND community_id=$2",
            [appeal.report_id, communityId],
          );
          const target = report.rows[0];
          if (target) {
            if (target.target_kind === "message") {
              await client.query(
                `UPDATE chat.messages message
                 SET moderator_hidden=false,moderator_removed_by=NULL,moderator_removed_at=NULL
                 FROM assets.assets asset
                 WHERE message.id=$1 AND message.asset_id=asset.id AND asset.community_id=$2
                   AND message.moderator_hidden`,
                [target.target_id, communityId],
              );
              await client.query(
                `UPDATE feeds.posts post
                 SET moderator_hidden=false,moderator_removed_by=NULL,moderator_removed_at=NULL
                 FROM assets.assets asset
                 WHERE post.id=$1 AND post.asset_id=asset.id AND asset.community_id=$2
                   AND post.moderator_hidden`,
                [target.target_id, communityId],
              );
            }
          }
        }
        await client.query(
          `UPDATE moderation.violations
           SET status='reversed',updated_at=now(),reviewed_at=COALESCE(reviewed_at,now())
           WHERE community_id=$1 AND user_id=$2
             AND (action_id=$3 OR ($4::text IS NOT NULL AND report_id=$4))`,
          [communityId, targetUserId, appeal.action_id, appeal.report_id ?? null],
        );
      }

      await client.query(
        `UPDATE moderation.appeals
         SET status=$1,reviewer_id=$2,decision_explanation=$3,decided_at=now(),updated_at=now(),
             decision_key=COALESCE($4,decision_key)
         WHERE id=$5`,
        [accepted ? "accepted" : "rejected", userId, explanation, decisionKey, appealId],
      );
      await this.moderation.audit(client, {
        communityId,
        actorId: userId,
        action: accepted ? "appeal.accepted" : "appeal.rejected",
        targetKind: "appeal",
        targetId: appealId,
        targetUserId,
        metadata: { explanation, actionId: appeal.action_id, originalActor },
      });
      await this.moderation.notify({
        userId: targetUserId,
        communityId,
        kind: accepted ? "appeal.accepted" : "appeal.rejected",
        title: accepted ? "Your appeal was accepted" : "Your appeal was rejected",
        body: explanation,
        data: { appealId, actionId: appeal.action_id },
        safetyCritical: true,
        dedupeKey: `appeal-decision:${appealId}`,
      });
      if (accepted) await this.moderation.invalidateRestriction(communityId, targetUserId);
      return { duplicate: false, status: accepted ? "accepted" : "rejected", explanation };
    });
    return outcome;
  }

  // ---------------------------------------------------------------------------
  // Escalation ladder
  // ---------------------------------------------------------------------------

  @Get("communities/:slug/escalation-ladder")
  async getLadder(@Param("slug") slug: string, @Req() request: ClusterRequest) {
    const communityId = await this.requireAdmin(slug, this.userId(request));
    return this.governance.ladder(communityId);
  }

  @Put("communities/:slug/escalation-ladder")
  async updateLadder(@Param("slug") slug: string, @Req() request: ClusterRequest, @Body() body: unknown) {
    const userId = this.userId(request);
    const input = parseBody(ladderSchema, body);
    const communityId = await this.requireAdmin(slug, userId);
    const steps = normaliseSteps(input.steps);
    await this.database.transaction(async client => {
      const before = await client.query<{ window_days: number; steps: unknown }>(
        "SELECT window_days,steps FROM communities.escalation_ladders WHERE community_id=$1",
        [communityId],
      );
      await client.query(
        `INSERT INTO communities.escalation_ladders (community_id,window_days,steps,updated_by,updated_at)
         VALUES ($1,$2,$3::jsonb,$4,now())
         ON CONFLICT (community_id) DO UPDATE
         SET window_days=EXCLUDED.window_days,steps=EXCLUDED.steps,
             updated_by=EXCLUDED.updated_by,updated_at=now()`,
        [communityId, input.windowDays, JSON.stringify(steps), userId],
      );
      await this.moderation.audit(client, {
        communityId,
        actorId: userId,
        action: "ladder.updated",
        targetKind: "ladder",
        targetId: communityId,
        before: before.rows[0] ?? null,
        after: { windowDays: input.windowDays, steps, notifyMembers: Boolean(input.notifyMembers) },
      });
      if (input.notifyMembers) {
        const members = await client.query<{ user_id: string }>(
          "SELECT user_id FROM communities.memberships WHERE community_id=$1 AND user_id<>$2",
          [communityId, userId],
        );
        const version = `${input.windowDays}:${steps.map(step => `${step.count}${step.action}`).join(",")}`;
        for (const member of members.rows) {
          await this.moderation.notify({
            userId: member.user_id,
            communityId,
            kind: "ladder.updated",
            title: "How warnings work in this cluster changed",
            body: "The moderation steps were updated and apply to future violations.",
            dedupeKey: `ladder:${communityId}:${version}:${member.user_id}`,
          });
        }
      }
    });
    return { windowDays: input.windowDays, steps };
  }

  // ---------------------------------------------------------------------------
  // Dashboard and violations
  // ---------------------------------------------------------------------------

  @Get("communities/:slug/moderation/overview")
  async overview(@Param("slug") slug: string, @Req() request: ClusterRequest) {
    const userId = this.userId(request);
    const communityId = await this.requireAdmin(slug, userId);
    const cacheKey = `clustergov:overview:${communityId}`;
    try {
      const cached = await this.redis.client.get(cacheKey);
      if (cached !== null) return JSON.parse(cached) as Record<string, unknown>;
    } catch {
      // Compute below.
    }
    const counts = await this.database.pool.query<Record<string, string>>(
      `SELECT
         (SELECT count(*) FROM moderation.reports
          WHERE community_id=$1 AND status='pending' AND is_platform_escalation=false
            AND (visible_to_owner_only=false OR $2))::text AS open_reports,
         (SELECT count(*) FROM moderation.violations
          WHERE community_id=$1 AND status IN ('suspected','reported'))::text AS pending_reviews,
         (SELECT count(*) FROM moderation.violations
          WHERE community_id=$1 AND status='confirmed'
            AND created_at > now() - interval '30 days')::text AS confirmed_30d,
         (SELECT count(*) FROM communities.member_restrictions
          WHERE community_id=$1 AND restriction IN ('timeout','banned')
            AND (expires_at IS NULL OR expires_at>now()))::text AS active_restrictions,
         (SELECT count(*) FROM moderation.appeals
          WHERE community_id=$1 AND status IN ('submitted','under_review'))::text AS open_appeals,
         (SELECT count(*) FROM moderation.actions
          WHERE community_id=$1 AND created_at > now() - interval '7 days')::text AS recent_actions`,
      [communityId, true],
    );
    const recent = await this.database.pool.query<Record<string, unknown>>(
      `SELECT action.id,action.action,action.reason,action.created_at,
              target.username AS target_username,actor.username AS actor_username
       FROM moderation.actions action
       LEFT JOIN users.profiles target ON target.id=action.target_user_id
       JOIN users.profiles actor ON actor.id=action.actor_id
       WHERE action.community_id=$1
       ORDER BY action.created_at DESC,action.id DESC LIMIT 5`,
      [communityId],
    );
    const row = counts.rows[0] ?? {};
    const payload = {
      openReports: Number(row.open_reports ?? 0),
      pendingReviews: Number(row.pending_reviews ?? 0),
      confirmedViolations: Number(row.confirmed_30d ?? 0),
      activeRestrictions: Number(row.active_restrictions ?? 0),
      openAppeals: Number(row.open_appeals ?? 0),
      recentActions: Number(row.recent_actions ?? 0),
      latestActions: recent.rows.map(item => ({
        id: String(item.id),
        action: String(item.action),
        reason: String(item.reason ?? ""),
        targetUsername: item.target_username ? String(item.target_username) : null,
        actorUsername: String(item.actor_username ?? ""),
        createdAt: iso(item.created_at),
      })),
    };
    try {
      await this.redis.client.set(cacheKey, JSON.stringify(payload), "EX", 30);
    } catch {
      // Ignore cache writes.
    }
    return payload;
  }

  @Get("communities/:slug/violations")
  async listViolations(
    @Param("slug") slug: string,
    @Req() request: ClusterRequest,
    @Query("ruleId") ruleId?: string,
    @Query("category") category?: string,
    @Query("severity") severity?: string,
    @Query("status") status?: string,
    @Query("detection") detection?: string,
    @Query("member") member?: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
    @Query("cursor") cursorValue?: string,
  ) {
    const userId = this.userId(request);
    const communityId = await this.requireAdmin(slug, userId);
    const cursor = decodeCursor(cursorValue);
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT violation.id,violation.status,violation.detection_method,violation.created_at,
              violation.activity_kind,violation.activity_ref,violation.rule_version,violation.evidence,
              violation.user_id,profile.username AS member_username,
              rule.title AS rule_title,rule.category,rule.severity,
              appeal.id AS appeal_id,appeal.status AS appeal_status
       FROM moderation.violations violation
       JOIN users.profiles profile ON profile.id=violation.user_id
       LEFT JOIN communities.rules rule ON rule.id=violation.rule_id
       LEFT JOIN moderation.appeals appeal ON appeal.action_id=violation.action_id
       WHERE violation.community_id=$1
         AND ($2::text IS NULL OR violation.rule_id=$2)
         AND ($3::text IS NULL OR rule.category=$3)
         AND ($4::text IS NULL OR rule.severity=$4)
         AND ($5::text IS NULL OR violation.status=$5)
         AND ($6::text IS NULL OR violation.detection_method=$6)
         AND ($7::text IS NULL OR profile.username ILIKE '%' || $7 || '%')
         AND ($8::timestamptz IS NULL OR violation.created_at >= $8)
         AND ($9::timestamptz IS NULL OR violation.created_at <= $9)
         AND ($10::timestamptz IS NULL OR (violation.created_at,violation.id) < ($10::timestamptz,$11::text))
       ORDER BY violation.created_at DESC,violation.id DESC LIMIT 51`,
      [
        communityId,
        ruleId || null,
        category || null,
        severity || null,
        status || null,
        detection || null,
        member || null,
        from ? new Date(from) : null,
        to ? new Date(to) : null,
        cursor?.createdAt ?? null,
        cursor?.id ?? "",
      ],
    );
    const items = result.rows.slice(0, 50).map(row => ({
      id: String(row.id),
      status: String(row.status),
      detectionMethod: String(row.detection_method),
      createdAt: iso(row.created_at),
      activityKind: String(row.activity_kind),
      activityRef: row.activity_ref ? String(row.activity_ref) : null,
      ruleVersion: row.rule_version === null ? null : Number(row.rule_version),
      member: { id: String(row.user_id), username: String(row.member_username ?? "") },
      rule: row.rule_title
        ? { title: String(row.rule_title), category: String(row.category ?? "other"), severity: String(row.severity ?? "low") }
        : null,
      appealId: row.appeal_id ? String(row.appeal_id) : null,
      appealStatus: row.appeal_status ? String(row.appeal_status) : null,
    }));
    const last = result.rows[49];
    return { items, nextCursor: result.rows.length > 50 && last ? encodeCursor(last.created_at, last.id) : null };
  }
}
