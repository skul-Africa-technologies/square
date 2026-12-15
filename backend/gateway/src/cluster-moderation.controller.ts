import { randomUUID } from "node:crypto";
import { Body, Controller, Delete, Get, Headers, Param, Patch, Post, Query, Req } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { AuthenticatedUser } from "@square/kernel";
import { ApiException, DatabaseService, OptionalAuth, Public, RedisRateLimiter } from "@square/kernel";
import { z } from "zod";
import {
  RULE_CATEGORIES,
  REPORT_REASONS,
  ClusterModerationService,
  cleanText,
  type RuleCategory,
} from "./cluster-moderation.service";
import {
  ACTION_MODES,
  ENFORCEMENT_TYPES,
  LADDER_ACTIONS,
  RULE_SEVERITIES,
  ClusterGovernanceService,
  parseLadderSteps,
} from "./cluster-governance.service";

type ClusterRequest = FastifyRequest & { user?: AuthenticatedUser };

const ruleCategorySchema = z.enum(RULE_CATEGORIES);
const enforcementConfigSchema = z.object({
  max: z.number().int().min(1).max(50).optional(),
  windowSeconds: z.number().int().min(5).max(300).optional(),
  windowMinutes: z.number().int().min(1).max(60).optional(),
  mode: z.enum(["no_links", "allow", "block"]).optional(),
  domains: z.array(z.string().trim().min(1).max(253)).max(50).optional(),
  newMemberDays: z.number().int().min(0).max(30).optional(),
}).strict();
const ladderStepInputSchema = z.object({
  count: z.number().int().min(1).max(50),
  action: z.enum(LADDER_ACTIONS),
  durationHours: z.number().int().min(1).max(720).optional(),
  message: z.string().max(200).optional(),
}).strict();
const ruleInputSchema = z.object({
  title: z.string().trim().min(1).max(80),
  description: z.string().max(500).default(""),
  category: ruleCategorySchema,
  notifyMembers: z.boolean().optional(),
  severity: z.enum(RULE_SEVERITIES).default("low"),
  enforcementType: z.enum(ENFORCEMENT_TYPES).default("manual"),
  enforcementConfig: enforcementConfigSchema.optional(),
  actionMode: z.enum(ACTION_MODES).default("flag"),
  ladderSteps: z.array(ladderStepInputSchema).min(1).max(5).optional(),
  ladderWindowDays: z.number().int().min(7).max(90).optional(),
  severityJumpStep: z.number().int().min(1).max(5).optional(),
}).strict();
const ruleCreateSchema = ruleInputSchema.extend({ position: z.number().int().min(0).max(500).optional() }).strict();
const reorderSchema = z.object({ ids: z.array(z.string().min(1).max(128)).max(100) }).strict();
const agreeSchema = z.object({ version: z.number().int().min(0) }).strict();
const rulesSettingsSchema = z.object({ rulesRequired: z.boolean() }).strict();
const reportSchema = z.object({
  targetKind: z.enum(["message", "user"]),
  targetId: z.string().trim().min(1).max(128),
  reason: z.enum(REPORT_REASONS),
  note: z.string().max(300).optional(),
  ruleId: z.string().max(128).optional(),
}).strict();
const platformReportSchema = z.object({
  reason: z.string().trim().min(1).max(80),
  note: z.string().max(300).optional(),
  targetKind: z.enum(["message", "user", "cluster"]).default("cluster"),
  targetId: z.string().max(128).optional(),
}).strict();
const actionSchema = z.object({
  action: z.enum(["dismiss", "hide", "warn", "restrict", "remove", "ban"]),
  reason: z.string().max(500).optional(),
  durationHours: z.number().int().min(1).max(2160).optional(),
  idempotencyKey: z.string().min(1).max(128).optional(),
}).strict();

type Membership = {
  communityId: string;
  role: "owner" | "admin" | "member" | null;
  rulesRequired: boolean;
  rulesVersion: number;
};

function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const parsed = schema.safeParse(body ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ApiException(400, "validation_failed", issue?.message ?? "Invalid request", issue?.path.join(".") || null);
  }
  return parsed.data;
}

function ruleView(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    communityId: String(row.community_id),
    title: String(row.title),
    description: String(row.description ?? ""),
    category: String(row.category) as RuleCategory,
    position: Number(row.position ?? 0),
    status: String(row.status) as "active" | "archived",
    version: Number(row.version ?? 1),
    severity: String(row.severity ?? "low"),
    enforcementType: String(row.enforcement_type ?? "manual"),
    enforcementConfig: (row.enforcement_config ?? {}) as Record<string, unknown>,
    actionMode: String(row.action_mode ?? "flag"),
    ladderSteps: Array.isArray(row.ladder_steps) ? row.ladder_steps : null,
    ladderWindowDays: row.ladder_window_days === null || row.ladder_window_days === undefined ? null : Number(row.ladder_window_days),
    severityJumpStep: row.severity_jump_step === null || row.severity_jump_step === undefined ? null : Number(row.severity_jump_step),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };
}

@Controller()
export class ClusterModerationController {
  constructor(
    private readonly database: DatabaseService,
    private readonly moderation: ClusterModerationService,
    private readonly governance: ClusterGovernanceService,
    private readonly rateLimiter: RedisRateLimiter,
  ) {}

  private userId(request: ClusterRequest): string {
    if (!request.user?.id) throw new ApiException(401, "unauthenticated", "Sign in to continue");
    return request.user.id;
  }

  private async membership(slug: string, userId: string): Promise<Membership> {
    const result = await this.database.pool.query<{
      id: string;
      role: "owner" | "admin" | "member" | null;
      rules_required: boolean;
      rules_version: number;
    }>(
      `SELECT community.id,membership.role,community.rules_required,community.rules_version
       FROM communities.communities community
       LEFT JOIN communities.memberships membership
         ON membership.community_id=community.id AND membership.user_id=$2
       WHERE (community.slug=$1 OR community.id=$1) AND community.deleted_at IS NULL`,
      [slug, userId],
    );
    const row = result.rows[0];
    if (!row) throw new ApiException(404, "not_found", "Cluster not found");
    return {
      communityId: row.id,
      role: row.role,
      rulesRequired: row.rules_required,
      rulesVersion: Number(row.rules_version ?? 0),
    };
  }

  private async requireMember(slug: string, userId: string): Promise<Membership> {
    const membership = await this.membership(slug, userId);
    if (!membership.role) throw new ApiException(403, "community_forbidden", "You must be a member of this cluster");
    return membership;
  }

  private async requireAdmin(slug: string, userId: string): Promise<Membership> {
    const membership = await this.requireMember(slug, userId);
    if (membership.role !== "owner" && membership.role !== "admin") {
      throw new ApiException(403, "community_forbidden", "Admin access is required");
    }
    return membership;
  }

  private async isBanned(communityId: string, userId: string): Promise<boolean> {
    const result = await this.database.pool.query(
      `SELECT 1 FROM communities.member_restrictions
       WHERE community_id=$1 AND user_id=$2 AND restriction='banned'
         AND (expires_at IS NULL OR expires_at>now()) LIMIT 1`,
      [communityId, userId],
    );
    return Boolean(result.rowCount);
  }

  // ---------------------------------------------------------------------------
  // Rules
  // ---------------------------------------------------------------------------

  @Get("communities/:slug/rules")
  @Public()
  @OptionalAuth()
  async listRules(@Param("slug") slug: string, @Req() request: ClusterRequest) {
    const membership = await this.membership(slug, request.user?.id ?? "");
    const admin = membership.role === "owner" || membership.role === "admin";
    const rules = await this.database.pool.query<Record<string, unknown>>(
      `SELECT * FROM communities.rules
       WHERE community_id=$1 AND ($2::boolean OR status='active')
       ORDER BY status='archived', position, created_at`,
      [membership.communityId, admin],
    );
    let acknowledged = true;
    if (request.user?.id && membership.rulesVersion > 0) {
      const ack = await this.database.pool.query<{ rules_version: number }>(
        "SELECT rules_version FROM communities.rule_acknowledgements WHERE community_id=$1 AND user_id=$2",
        [membership.communityId, request.user.id],
      );
      acknowledged = Number(ack.rows[0]?.rules_version ?? 0) >= membership.rulesVersion;
    }
    return {
      items: rules.rows.map(ruleView),
      canManage: admin,
      role: membership.role,
      agreementRequired: membership.rulesRequired,
      rulesVersion: membership.rulesVersion,
      acknowledged,
    };
  }

  @Post("communities/:slug/rules")
  async createRule(@Param("slug") slug: string, @Req() request: ClusterRequest, @Body() body: unknown) {
    const actorId = this.userId(request);
    const input = parseBody(ruleCreateSchema, body);
    const membership = await this.requireAdmin(slug, actorId);
    const columns = {
      severity: input.severity,
      enforcementType: input.enforcementType,
      enforcementConfig: input.enforcementConfig ?? {},
      actionMode: input.actionMode,
      ladderSteps: input.ladderSteps ? parseLadderSteps(input.ladderSteps) : [],
      ladderWindowDays: input.ladderWindowDays ?? null,
      severityJumpStep: input.severityJumpStep ?? null,
    };
    const view = await this.database.transaction(async client => {
      const active = await client.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM communities.rules WHERE community_id=$1 AND status='active'",
        [membership.communityId],
      );
      if (Number(active.rows[0]?.count ?? 0) >= 20) {
        throw new ApiException(409, "rule_limit_reached", "A cluster can have at most 20 active rules");
      }
      const position = input.position ?? Number(active.rows[0]?.count ?? 0);
      const id = randomUUID();
      const inserted = await client.query<Record<string, unknown>>(
        `INSERT INTO communities.rules
           (id,community_id,title,description,category,position,created_by,updated_by,
            severity,enforcement_type,enforcement_config,action_mode,ladder_steps,ladder_window_days,severity_jump_step)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$7,$8,$9,$10::jsonb,$11,$12::jsonb,$13,$14)
         RETURNING *`,
        [
          id,
          membership.communityId,
          cleanText(input.title, 80),
          cleanText(input.description, 500),
          input.category,
          position,
          actorId,
          columns.severity,
          columns.enforcementType,
          JSON.stringify(columns.enforcementConfig),
          columns.actionMode,
          JSON.stringify(columns.ladderSteps),
          columns.ladderWindowDays,
          columns.severityJumpStep,
        ],
      );
      await client.query(
        "UPDATE communities.communities SET rules_version=GREATEST(rules_version,1) WHERE id=$1",
        [membership.communityId],
      );
      await this.moderation.audit(client, {
        communityId: membership.communityId,
        actorId,
        action: "rule.created",
        targetKind: "rule",
        targetId: id,
        after: ruleView(inserted.rows[0]),
      });
      return ruleView(inserted.rows[0]);
    });
    await this.governance.invalidateRules(membership.communityId);
    return view;
  }

  @Patch("communities/:slug/rules/:ruleId")
  async updateRule(
    @Param("slug") slug: string,
    @Param("ruleId") ruleId: string,
    @Req() request: ClusterRequest,
    @Body() body: unknown,
  ) {
    const actorId = this.userId(request);
    const input = parseBody(ruleInputSchema, body);
    const membership = await this.requireAdmin(slug, actorId);
    const steps = input.ladderSteps ? parseLadderSteps(input.ladderSteps) : [];
    const view = await this.database.transaction(async client => {
      const current = await client.query<Record<string, unknown>>(
        "SELECT * FROM communities.rules WHERE id=$1 AND community_id=$2 FOR UPDATE",
        [ruleId, membership.communityId],
      );
      const before = current.rows[0];
      if (!before) throw new ApiException(404, "not_found", "Rule not found");
      if (before.status === "archived") {
        throw new ApiException(409, "rule_archived", "Restore this rule before you edit it");
      }
      const updated = await client.query<Record<string, unknown>>(
        `UPDATE communities.rules
         SET title=$1,description=$2,category=$3,version=version+1,updated_by=$4,updated_at=now(),
             severity=$7,enforcement_type=$8,enforcement_config=$9::jsonb,action_mode=$10,
             ladder_steps=$11::jsonb,ladder_window_days=$12,severity_jump_step=$13
         WHERE id=$5 AND community_id=$6
         RETURNING *`,
        [
          cleanText(input.title, 80),
          cleanText(input.description, 500),
          input.category,
          actorId,
          ruleId,
          membership.communityId,
          input.severity,
          input.enforcementType,
          JSON.stringify(input.enforcementConfig ?? {}),
          input.actionMode,
          JSON.stringify(steps),
          input.ladderWindowDays ?? null,
          input.severityJumpStep ?? null,
        ],
      );
      await this.moderation.audit(client, {
        communityId: membership.communityId,
        actorId,
        action: "rule.updated",
        targetKind: "rule",
        targetId: ruleId,
        before: ruleView(before),
        after: ruleView(updated.rows[0]),
      });
      if (input.notifyMembers) {
        const nextVersion = Number(updated.rows[0]?.version ?? 1);
        await client.query(
          "UPDATE communities.communities SET rules_version=GREATEST(rules_version,$1) WHERE id=$2",
          [nextVersion, membership.communityId],
        );
        const members = await client.query<{ user_id: string }>(
          "SELECT user_id FROM communities.memberships WHERE community_id=$1 AND user_id<>$2",
          [membership.communityId, actorId],
        );
        for (const member of members.rows) {
          await this.moderation.notify({
            userId: member.user_id,
            communityId: membership.communityId,
            kind: "rules.updated",
            title: "The cluster rules changed",
            body: "Read the updated rules and accept them.",
            dedupeKey: `rules:${membership.communityId}:${nextVersion}:${member.user_id}`,
          });
        }
      }
      return ruleView(updated.rows[0]);
    });
    await this.governance.invalidateRules(membership.communityId);
    return view;
  }

  @Post("communities/:slug/rules/:ruleId/archive")
  async archiveRule(@Param("slug") slug: string, @Param("ruleId") ruleId: string, @Req() request: ClusterRequest) {
    return this.setRuleStatus(slug, ruleId, this.userId(request), "archived");
  }

  @Post("communities/:slug/rules/:ruleId/restore")
  async restoreRule(@Param("slug") slug: string, @Param("ruleId") ruleId: string, @Req() request: ClusterRequest) {
    return this.setRuleStatus(slug, ruleId, this.userId(request), "active");
  }

  private async setRuleStatus(slug: string, ruleId: string, actorId: string, status: "active" | "archived") {
    const membership = await this.requireAdmin(slug, actorId);
    const view = await this.database.transaction(async client => {
      const current = await client.query<Record<string, unknown>>(
        "SELECT * FROM communities.rules WHERE id=$1 AND community_id=$2 FOR UPDATE",
        [ruleId, membership.communityId],
      );
      const before = current.rows[0];
      if (!before) throw new ApiException(404, "not_found", "Rule not found");
      if (status === "active" && before.status === "archived") {
        const active = await client.query<{ count: string }>(
          "SELECT count(*)::text AS count FROM communities.rules WHERE community_id=$1 AND status='active'",
          [membership.communityId],
        );
        if (Number(active.rows[0]?.count ?? 0) >= 20) {
          throw new ApiException(409, "rule_limit_reached", "A cluster can have at most 20 active rules");
        }
      }
      const updated = await client.query<Record<string, unknown>>(
        "UPDATE communities.rules SET status=$1,version=version+1,updated_by=$2,updated_at=now() WHERE id=$3 AND community_id=$4 RETURNING *",
        [status, actorId, ruleId, membership.communityId],
      );
      await this.moderation.audit(client, {
        communityId: membership.communityId,
        actorId,
        action: status === "archived" ? "rule.archived" : "rule.restored",
        targetKind: "rule",
        targetId: ruleId,
        before: ruleView(before),
        after: ruleView(updated.rows[0]),
      });
      return ruleView(updated.rows[0]);
    });
    await this.governance.invalidateRules(membership.communityId);
    return view;
  }

  @Post("communities/:slug/rules/reorder")
  async reorderRules(@Param("slug") slug: string, @Req() request: ClusterRequest, @Body() body: unknown) {
    const actorId = this.userId(request);
    const input = parseBody(reorderSchema, body);
    const membership = await this.requireAdmin(slug, actorId);
    await this.database.transaction(async client => {
      const existing = await client.query<{ id: string }>(
        "SELECT id FROM communities.rules WHERE community_id=$1 AND status='active'",
        [membership.communityId],
      );
      const known = new Set(existing.rows.map(row => row.id));
      if (input.ids.length !== known.size || input.ids.some(id => !known.has(id))) {
        throw new ApiException(400, "validation_failed", "The rule order is out of date. Reload and try again.", "ids");
      }
      for (const [index, id] of input.ids.entries()) {
        await client.query(
          "UPDATE communities.rules SET position=$1,updated_at=now() WHERE id=$2 AND community_id=$3",
          [index, id, membership.communityId],
        );
      }
      await this.moderation.audit(client, {
        communityId: membership.communityId,
        actorId,
        action: "rule.reordered",
        targetKind: "community",
        targetId: membership.communityId,
        after: { ids: input.ids },
      });
    });
    return { ok: true };
  }

  @Patch("communities/:slug/rules-settings")
  async updateRulesSettings(@Param("slug") slug: string, @Req() request: ClusterRequest, @Body() body: unknown) {
    const actorId = this.userId(request);
    const input = parseBody(rulesSettingsSchema, body);
    const membership = await this.requireAdmin(slug, actorId);
    await this.database.transaction(async client => {
      await client.query(
        "UPDATE communities.communities SET rules_required=$1 WHERE id=$2",
        [input.rulesRequired, membership.communityId],
      );
      await this.moderation.audit(client, {
        communityId: membership.communityId,
        actorId,
        action: "rules.agreement_setting_changed",
        targetKind: "community",
        targetId: membership.communityId,
        after: { rulesRequired: input.rulesRequired },
      });
    });
    return { ok: true };
  }

  @Post("communities/:slug/rules/agree")
  async agreeToRules(@Param("slug") slug: string, @Req() request: ClusterRequest, @Body() body: unknown) {
    const actorId = this.userId(request);
    const input = parseBody(agreeSchema, body);
    const membership = await this.requireMember(slug, actorId);
    if (input.version !== membership.rulesVersion) {
      throw new ApiException(409, "rules_version_changed", "The rules changed. Reload them and accept again.");
    }
    await this.database.pool.query(
      `INSERT INTO communities.rule_acknowledgements (community_id,user_id,rules_version,acknowledged_at)
       VALUES ($1,$2,$3,now())
       ON CONFLICT (community_id,user_id) DO UPDATE
       SET rules_version=GREATEST(communities.rule_acknowledgements.rules_version,EXCLUDED.rules_version),
           acknowledged_at=now()`,
      [membership.communityId, actorId, input.version],
    );
    return { ok: true, rulesVersion: input.version };
  }

  // ---------------------------------------------------------------------------
  // Reports
  // ---------------------------------------------------------------------------

  @Post("communities/:slug/reports")
  async createReport(
    @Param("slug") slug: string,
    @Req() request: ClusterRequest,
    @Body() body: unknown,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    const reporterId = this.userId(request);
    const input = parseBody(reportSchema, body);
    const membership = await this.requireMember(slug, reporterId);
    if (await this.isBanned(membership.communityId, reporterId)) {
      throw new ApiException(403, "MEMBER_RESTRICTED", "You cannot report in this cluster");
    }
    const key = idempotencyKey?.slice(0, 128) ?? null;
    const limited = await this.rateLimiter.consume(`cluster-report:${membership.communityId}`, reporterId, {
      limit: 10,
      windowMs: 60 * 60_000,
    });
    if (!limited.allowed) {
      throw new ApiException(429, "rate_limited", "Too many reports. Try again later.", null, Math.ceil(limited.retryAfterMs / 1000));
    }

    let target: {
      authorId: string;
      authorUsername: string;
      authorRole: string | null;
      assetId: string | null;
      assetName: string | null;
      seq: number | null;
      messageId: string | null;
      text: string | null;
      createdAt: string | null;
      card?: { tone: string; title: string; body: string; attachmentNames: string[]; mentionsAll: boolean };
    };
    if (input.targetKind === "message") {
      const result = await this.database.pool.query<{
        author_id: string;
        author_username: string;
        author_role: string | null;
        asset_id: string;
        asset_name: string;
        seq: number | null;
        body: string;
        created_at: Date;
      }>(
        `SELECT * FROM (
           SELECT message.id,message.author_id,author.username AS author_username,
                  author_membership.role AS author_role,asset.id AS asset_id,asset.name AS asset_name,
                  message.seq,message.body,message.created_at
           FROM chat.messages message
           JOIN assets.assets asset ON asset.id=message.asset_id
           JOIN communities.communities community ON community.id=asset.community_id
           JOIN users.profiles author ON author.id=message.author_id
           LEFT JOIN communities.memberships author_membership
             ON author_membership.community_id=community.id AND author_membership.user_id=message.author_id
           WHERE message.id=$1 AND message.deleted_at IS NULL
             AND asset.deleted_at IS NULL AND community.id=$2 AND community.deleted_at IS NULL
           UNION ALL
           SELECT post.id,post.author_id,author.username,author_membership.role,asset.id,asset.name,
                  NULL::bigint,post.body,post.created_at
           FROM feeds.posts post
           JOIN assets.assets asset ON asset.id=post.asset_id
           JOIN communities.communities community ON community.id=asset.community_id
           JOIN users.profiles author ON author.id=post.author_id
           LEFT JOIN communities.memberships author_membership
             ON author_membership.community_id=community.id AND author_membership.user_id=post.author_id
           WHERE post.id=$1 AND post.deleted_at IS NULL
             AND asset.deleted_at IS NULL AND community.id=$2 AND community.deleted_at IS NULL
         ) found LIMIT 1`,
        [input.targetId, membership.communityId],
      );
      const row = result.rows[0];
      if (!row) throw new ApiException(404, "not_found", "Message not found in this cluster");
      // Card snapshot: tone/title/body/attachment names/mentions_all when the target is a card.
      let card: { tone: string; title: string; body: string; attachmentNames: string[]; mentionsAll: boolean } | undefined;
      const cardRow = await this.database.pool.query<{ kind: string; card_tone: string | null; card_title: string | null; card_body: string | null; mentions_all: boolean }>(
        "SELECT kind,card_tone,card_title,card_body,mentions_all FROM chat.messages WHERE id=$1",
        [input.targetId],
      );
      if (cardRow.rows[0]?.kind === "card" && cardRow.rows[0].card_tone) {
        const atts = await this.database.pool.query<{ name: string }>(
          "SELECT name FROM chat.message_attachments WHERE message_id=$1 ORDER BY position,created_at",
          [input.targetId],
        );
        card = {
          tone: cardRow.rows[0].card_tone,
          title: cardRow.rows[0].card_title ?? "",
          body: cardRow.rows[0].card_body ?? "",
          attachmentNames: atts.rows.map(a => a.name),
          mentionsAll: Boolean(cardRow.rows[0].mentions_all),
        };
      }
      if (row.author_id === reporterId) throw new ApiException(400, "validation_failed", "You cannot report yourself", "targetId");
      target = {
        authorId: row.author_id,
        authorUsername: row.author_username,
        authorRole: row.author_role,
        assetId: row.asset_id,
        assetName: row.asset_name,
        seq: row.seq === null ? null : Number(row.seq),
        messageId: input.targetId,
        text: row.body,
        createdAt: row.created_at.toISOString(),
        ...(card ? { card } : {}),
      };
    } else {
      const result = await this.database.pool.query<{
        user_id: string;
        username: string;
        role: string;
      }>(
        `SELECT target.user_id,profile.username,target.role
         FROM communities.memberships target
         JOIN users.profiles profile ON profile.id=target.user_id
         WHERE target.community_id=$1 AND target.user_id=$2 AND profile.deleted_at IS NULL`,
        [membership.communityId, input.targetId],
      );
      const row = result.rows[0];
      if (!row) throw new ApiException(404, "not_found", "Cluster member not found");
      if (row.user_id === reporterId) throw new ApiException(400, "validation_failed", "You cannot report yourself", "targetId");
      target = {
        authorId: row.user_id,
        authorUsername: row.username,
        authorRole: row.role,
        assetId: null,
        assetName: null,
        seq: null,
        messageId: null,
        text: null,
        createdAt: null,
      };
    }

    let rule: { id: string; version: number } | null = null;
    if (input.ruleId) {
      const ruleRow = await this.database.pool.query<{ id: string; version: number }>(
        "SELECT id,version FROM communities.rules WHERE id=$1 AND community_id=$2 AND status='active'",
        [input.ruleId, membership.communityId],
      );
      if (!ruleRow.rows[0]) throw new ApiException(400, "validation_failed", "Choose an active rule from this cluster", "ruleId");
      rule = ruleRow.rows[0];
    }

    const snapshot = {
      targetKind: input.targetKind,
      messageId: target.messageId,
      text: target.text,
      authorId: target.authorId,
      authorUsername: target.authorUsername,
      assetId: target.assetId,
      assetName: target.assetName,
      seq: target.seq,
      createdAt: target.createdAt,
      capturedAt: new Date().toISOString(),
      ...(target.card ? { card: target.card } : {}),
    };
    const onePerTarget = await this.database.pool.query<{ id: string }>(
      `SELECT id FROM moderation.reports
       WHERE community_id=$1 AND reporter_id=$2 AND target_kind=$3 AND target_id=$4`,
      [membership.communityId, reporterId, input.targetKind, input.targetId],
    );
    if (onePerTarget.rows[0]) return { id: onePerTarget.rows[0].id, duplicate: true };

    const reportId = randomUUID();
    try {
      await this.database.transaction(async client => {
        await client.query(
          `INSERT INTO moderation.reports
             (id,community_id,reporter_id,target_kind,target_id,reported_user_id,reason,details,
              rule_id,rule_version,snapshot,idempotency_key,visible_to_owner_only,is_platform_escalation)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14)`,
          [
            reportId,
            membership.communityId,
            reporterId,
            input.targetKind,
            input.targetId,
            target.authorId,
            input.reason,
            cleanText(input.note ?? "", 300),
            rule?.id ?? null,
            rule?.version ?? null,
            JSON.stringify(snapshot),
            key,
            target.authorRole === "admin",
            target.authorRole === "owner",
          ],
        );
        await this.moderation.audit(client, {
          communityId: membership.communityId,
          actorId: reporterId,
          action: "report.created",
          targetKind: input.targetKind,
          targetId: input.targetId,
          targetUserId: target.authorId,
          metadata: { reportId, reason: input.reason, ruleId: rule?.id ?? null, ruleVersion: rule?.version ?? null },
        });
        if (target.authorRole !== "owner") {
          await this.governance.recordReportViolation(client, {
            communityId: membership.communityId,
            reportId,
            userId: target.authorId,
            ruleId: rule?.id ?? null,
            ruleVersion: rule?.version ?? null,
            targetKind: input.targetKind,
            targetId: input.targetId,
            snapshot,
          });
        }
        if (target.authorRole === "owner") {
          // Reports against the owner never enter the cluster queue.
          await client.query(
            `INSERT INTO moderation.platform_reports
               (id,community_id,reporter_id,target_kind,target_id,reason,note,snapshot,source_report_id)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)`,
            [
              randomUUID(),
              membership.communityId,
              reporterId,
              input.targetKind,
              input.targetId,
              input.reason,
              cleanText(input.note ?? "", 300),
              JSON.stringify(snapshot),
              reportId,
            ],
          );
        }
        const staff = await client.query<{ user_id: string }>(
          `SELECT user_id FROM communities.memberships
           WHERE community_id=$1 AND role IN ('owner','admin') AND user_id<>$2 AND user_id<>$3`,
          [membership.communityId, target.authorId, reporterId],
        );
        if (target.authorRole !== "owner") {
          for (const member of staff.rows) {
            await this.moderation.notify({
              userId: member.user_id,
              communityId: membership.communityId,
              kind: "report.created",
              title: "A new report needs review",
              body: "Open Moderation to see the case.",
              dedupeKey: `report-staff:${membership.communityId}:${input.targetKind}:${input.targetId}:${member.user_id}`,
            });
          }
        }
      });
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "23505") {
        const existing = await this.database.pool.query<{ id: string }>(
          `SELECT id FROM moderation.reports
           WHERE community_id=$1 AND reporter_id=$2 AND target_kind=$3 AND target_id=$4`,
          [membership.communityId, reporterId, input.targetKind, input.targetId],
        );
        if (existing.rows[0]) return { id: existing.rows[0].id, duplicate: true };
      }
      throw error;
    }
    return { id: reportId, duplicate: false };
  }

  @Get("communities/:slug/reports")
  async listReports(
    @Param("slug") slug: string,
    @Req() request: ClusterRequest,
    @Query("status") statusValue?: string,
    @Query("cursor") cursor?: string,
  ) {
    const userId = this.userId(request);
    const membership = await this.requireAdmin(slug, userId);
    const status = statusValue === "handled" ? "handled" : "open";
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT report.id,report.target_kind,report.target_id,report.reason,report.details,
              report.status,report.created_at,report.reported_user_id,report.rule_id,report.rule_version,
              report.visible_to_owner_only,report.is_platform_escalation,
              target.username AS reported_username,
              rule.title AS rule_title,
              count(*) OVER (PARTITION BY report.target_kind,report.target_id)::int AS report_count
       FROM moderation.reports report
       LEFT JOIN users.profiles target ON target.id=report.reported_user_id
       LEFT JOIN communities.rules rule ON rule.id=report.rule_id
       WHERE report.community_id=$1
         AND report.is_platform_escalation=false
         AND ($2::boolean OR report.visible_to_owner_only=false)
         AND ($3='open' AND report.status='pending' OR $3='handled' AND report.status IN ('resolved','dismissed'))
         AND ($4::timestamptz IS NULL OR report.created_at<$4)
       ORDER BY report.created_at DESC,report.id DESC
       LIMIT 200`,
      [membership.communityId, membership.role === "owner", status, cursor ? new Date(cursor) : null],
    );
    const groups = new Map<string, {
      id: string;
      targetKind: string;
      targetId: string;
      reportedUserId: string | null;
      reportedUsername: string | null;
      reasons: string[];
      reportCount: number;
      ruleId: string | null;
      ruleTitle: string | null;
      ruleVersion: number | null;
      status: string;
      note: string;
      createdAt: string;
    }>();
    for (const row of result.rows) {
      const key = `${row.target_kind}:${row.target_id}`;
      const existing = groups.get(key);
      if (existing) {
        if (!existing.reasons.includes(String(row.reason))) existing.reasons.push(String(row.reason));
        existing.reportCount = Math.max(existing.reportCount, Number(row.report_count ?? 1));
        continue;
      }
      groups.set(key, {
        id: String(row.id),
        targetKind: String(row.target_kind),
        targetId: String(row.target_id),
        reportedUserId: row.reported_user_id ? String(row.reported_user_id) : null,
        reportedUsername: row.reported_username ? String(row.reported_username) : null,
        reasons: [String(row.reason)],
        reportCount: Number(row.report_count ?? 1),
        ruleId: row.rule_id ? String(row.rule_id) : null,
        ruleTitle: row.rule_title ? String(row.rule_title) : null,
        ruleVersion: row.rule_version === null ? null : Number(row.rule_version),
        status: String(row.status),
        note: String(row.details ?? ""),
        createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
      });
    }
    const items = [...groups.values()];
    const last = result.rows.at(-1);
    return {
      items,
      nextCursor: result.rows.length >= 200 && last ? new Date(String(last.created_at)).toISOString() : null,
    };
  }

  @Get("communities/:slug/reports/:id")
  async reportCase(@Param("slug") slug: string, @Param("id") reportId: string, @Req() request: ClusterRequest) {
    const userId = this.userId(request);
    const membership = await this.requireAdmin(slug, userId);
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT report.*,target.username AS reported_username,rule.title AS rule_title,
              reporter.username AS reporter_username
       FROM moderation.reports report
       LEFT JOIN users.profiles target ON target.id=report.reported_user_id
       LEFT JOIN users.profiles reporter ON reporter.id=report.reporter_id
       LEFT JOIN communities.rules rule ON rule.id=report.rule_id
       WHERE report.id=$1 AND report.community_id=$2`,
      [reportId, membership.communityId],
    );
    const report = result.rows[0];
    if (!report || report.is_platform_escalation) throw new ApiException(404, "not_found", "Report not found");
    if (report.visible_to_owner_only && membership.role !== "owner") {
      throw new ApiException(404, "not_found", "Report not found");
    }
    const snapshot = (report.snapshot ?? {}) as {
      assetId?: string;
      seq?: number;
      messageId?: string;
      text?: string;
      authorUsername?: string;
      createdAt?: string;
    };
    let context: Array<{ id: string; authorUsername: string; text: string; createdAt: string; seq: number }> = [];
    if (snapshot.assetId && snapshot.seq !== undefined) {
      const messages = await this.database.pool.query<Record<string, unknown>>(
        `SELECT message.id,message.seq,message.body,message.created_at,profile.username
         FROM chat.messages message JOIN users.profiles profile ON profile.id=message.author_id
         WHERE message.asset_id=$1 AND message.seq BETWEEN $2 AND $3
         ORDER BY message.seq LIMIT 20`,
        [snapshot.assetId, Number(snapshot.seq) - 3, Number(snapshot.seq) + 3],
      );
      context = messages.rows.map(row => ({
        id: String(row.id),
        authorUsername: String(row.username),
        text: String(row.body ?? "").slice(0, 2000),
        createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
        seq: Number(row.seq),
      }));
    }
    const history = await this.database.pool.query<Record<string, unknown>>(
      `SELECT action.id,action.action,action.reason,action.created_at,action.expires_at,
              actor.username AS actor_username
       FROM moderation.actions action
       JOIN users.profiles actor ON actor.id=action.actor_id
       WHERE action.community_id=$1 AND action.target_user_id=$2
       ORDER BY action.created_at DESC,action.id DESC LIMIT 10`,
      [membership.communityId, report.reported_user_id],
    );
    return {
      id: String(report.id),
      targetKind: String(report.target_kind),
      targetId: String(report.target_id),
      reason: String(report.reason),
      note: String(report.details ?? ""),
      status: String(report.status),
      createdAt: report.created_at instanceof Date ? report.created_at.toISOString() : String(report.created_at),
      reportedUser: report.reported_user_id
        ? { id: String(report.reported_user_id), username: String(report.reported_username ?? "") }
        : null,
      reporter: membership.role === "owner" && report.reporter_username
        ? { id: String(report.reporter_id), username: String(report.reporter_username) }
        : null,
      rule: report.rule_id ? { id: String(report.rule_id), title: String(report.rule_title ?? ""), version: Number(report.rule_version ?? 1) } : null,
      snapshot: { ...snapshot },
      context,
      history: history.rows.map(row => ({
        id: String(row.id),
        action: String(row.action),
        reason: String(row.reason ?? ""),
        createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
        expiresAt: row.expires_at ? (row.expires_at instanceof Date ? row.expires_at.toISOString() : String(row.expires_at)) : null,
        actorUsername: String(row.actor_username ?? ""),
      })),
    };
  }

  @Post("communities/:slug/reports/:id/actions")
  async actOnReport(
    @Param("slug") slug: string,
    @Param("id") reportId: string,
    @Req() request: ClusterRequest,
    @Body() body: unknown,
  ) {
    const actorId = this.userId(request);
    const input = parseBody(actionSchema, body);
    const membership = await this.requireAdmin(slug, actorId);
    return this.database.transaction(async client => {
      const locked = await client.query<Record<string, unknown>>(
        "SELECT * FROM moderation.reports WHERE id=$1 AND community_id=$2 FOR UPDATE",
        [reportId, membership.communityId],
      );
      const report = locked.rows[0];
      if (!report || report.is_platform_escalation) throw new ApiException(404, "not_found", "Report not found");
      if (report.visible_to_owner_only && membership.role !== "owner") {
        throw new ApiException(403, "community_forbidden", "Only the owner can act on this report");
      }
      if (report.status !== "pending") {
        const previous = await client.query<Record<string, unknown>>(
          "SELECT * FROM moderation.actions WHERE report_id=$1 ORDER BY created_at DESC LIMIT 1",
          [reportId],
        );
        return { ok: true, action: previous.rows[0] ? String(previous.rows[0].action) : null, duplicate: true };
      }
      const targetUserId = report.reported_user_id ? String(report.reported_user_id) : null;
      if (!targetUserId) throw new ApiException(400, "validation_failed", "This report has no actionable member");
      if (targetUserId === actorId) throw new ApiException(403, "community_forbidden", "You cannot act on yourself");
      const target = await client.query<{ role: string }>(
        "SELECT role FROM communities.memberships WHERE community_id=$1 AND user_id=$2 FOR UPDATE",
        [membership.communityId, targetUserId],
      );
      const targetRole = target.rows[0]?.role ?? null;
      if (targetRole === "owner") {
        throw new ApiException(403, "community_forbidden", "Nobody can act on the owner");
      }
      if (membership.role === "admin" && targetRole !== "member") {
        throw new ApiException(403, "community_forbidden", "Only the owner can act on an admin");
      }
      const reason = cleanText(input.reason ?? "", 500);
      const idempotencyKey = input.idempotencyKey?.slice(0, 128) ?? null;
      if (idempotencyKey) {
        const duplicate = await client.query<{ id: string }>(
          "SELECT id FROM moderation.actions WHERE actor_id=$1 AND idempotency_key=$2",
          [actorId, idempotencyKey],
        );
        if (duplicate.rows[0]) return { ok: true, action: input.action, duplicate: true };
      }
      let expiresAt: string | null = null;
      if (input.action === "restrict") {
        const hours = input.durationHours ?? 24;
        if (hours < 1 || hours > 2160) {
          throw new ApiException(400, "validation_failed", "A restriction can last from 1 hour to 90 days", "durationHours");
        }
        expiresAt = new Date(Date.now() + hours * 60 * 60_000).toISOString();
      }
      const actionId = randomUUID();
      let nextReportStatus: "resolved" | "dismissed" = input.action === "dismiss" ? "dismissed" : "resolved";

      if (input.action === "hide") {
        // Keep the original text for the audit view; hide it from members only.
        await client.query(
          `UPDATE chat.messages message
           SET moderator_hidden=true,moderator_removed_by=$3,moderator_removed_at=now()
           FROM assets.assets asset
           WHERE message.id=$1 AND message.asset_id=asset.id AND asset.community_id=$2`,
          [report.target_id, membership.communityId, actorId],
        );
        await client.query(
          `UPDATE feeds.posts post
           SET moderator_hidden=true,moderator_removed_by=$3,moderator_removed_at=now()
           FROM assets.assets asset
           WHERE post.id=$1 AND post.asset_id=asset.id AND asset.community_id=$2`,
          [report.target_id, membership.communityId, actorId],
        );
      }
      if (input.action === "restrict" || input.action === "ban") {
        const restriction = input.action === "ban" ? "banned" : "timeout";
        await client.query(
          `INSERT INTO communities.member_restrictions
             (community_id,user_id,restriction,expires_at,reason,created_by,source_action_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (community_id,user_id,restriction) DO UPDATE
           SET expires_at=EXCLUDED.expires_at,reason=EXCLUDED.reason,created_by=EXCLUDED.created_by,
               source_action_id=EXCLUDED.source_action_id,created_at=now()`,
          [membership.communityId, targetUserId, restriction, expiresAt, reason, actorId, actionId],
        );
        if (input.action === "ban") {
          const removed = await client.query(
            "DELETE FROM communities.memberships WHERE community_id=$1 AND user_id=$2 RETURNING 1",
            [membership.communityId, targetUserId],
          );
          if (removed.rowCount) {
            await client.query(
              "UPDATE communities.communities SET member_count=GREATEST(member_count-1,0) WHERE id=$1",
              [membership.communityId],
            );
          }
        }
      }
      if (input.action === "remove") {
        const removed = await client.query(
          "DELETE FROM communities.memberships WHERE community_id=$1 AND user_id=$2 RETURNING 1",
          [membership.communityId, targetUserId],
        );
        if (removed.rowCount) {
          await client.query(
            "UPDATE communities.communities SET member_count=GREATEST(member_count-1,0) WHERE id=$1",
            [membership.communityId],
          );
        }
      }

      await client.query(
        `INSERT INTO moderation.actions
           (id,community_id,report_id,actor_id,target_user_id,action,reason,rule_id,rule_version,
            expires_at,idempotency_key)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          actionId,
          membership.communityId,
          reportId,
          actorId,
          targetUserId,
          input.action,
          reason,
          report.rule_id ?? null,
          report.rule_version ?? null,
          expiresAt,
          idempotencyKey,
        ],
      );
      await this.governance.resolveReportViolations(client, {
        communityId: membership.communityId,
        reportId,
        action: input.action,
        actionId,
        actorId,
      });
      await client.query(
        `UPDATE moderation.reports
         SET status=$1,resolution_action=$2,resolution_note=$3,resolved_by=$4,resolved_at=now(),handled_at=now()
         WHERE community_id=$5 AND target_kind=$6 AND target_id=$7 AND status='pending'`,
        [
          nextReportStatus,
          input.action === "restrict" ? "timeout" : input.action === "ban" ? "ban" : input.action === "hide" ? "delete_content" : input.action,
          reason,
          actorId,
          membership.communityId,
          report.target_kind,
          report.target_id,
        ],
      );
      await this.moderation.audit(client, {
        communityId: membership.communityId,
        actorId,
        action: `report.${input.action}`,
        targetKind: "report",
        targetId: reportId,
        targetUserId,
        metadata: { reason, ruleId: report.rule_id ?? null, ruleVersion: report.rule_version ?? null, expiresAt },
      });

      const notice: Record<string, { title: string; body: string }> = {
        dismiss: { title: "A report was reviewed", body: "No action was needed." },
        hide: { title: "A message was removed", body: reason || "A moderator removed your message." },
        warn: { title: "Warning from a moderator", body: reason || "Follow the cluster rules." },
        restrict: {
          title: "You are restricted in this cluster",
          body: `${reason || "You cannot send messages."}${expiresAt ? ` Until ${new Date(expiresAt).toUTCString()}.` : ""}`,
        },
        remove: { title: "You were removed from this cluster", body: reason || "A moderator removed you." },
        ban: { title: "You were banned from this cluster", body: reason || "You cannot rejoin this cluster." },
      };
      if (input.action !== "dismiss") {
        await this.moderation.notify({
          userId: targetUserId,
          communityId: membership.communityId,
          kind: `moderation.${input.action}`,
          title: notice[input.action].title,
          body: notice[input.action].body,
          data: { actionId },
          dedupeKey: `moderation:${actionId}`,
          safetyCritical: true,
        });
      }
      const reporter = await client.query<{ reporter_id: string }>(
        "SELECT reporter_id FROM moderation.reports WHERE community_id=$1 AND target_kind=$2 AND target_id=$3 LIMIT 1",
        [membership.communityId, report.target_kind, report.target_id],
      );
      if (reporter.rows[0]?.reporter_id) {
        await this.moderation.notify({
          userId: reporter.rows[0].reporter_id,
          communityId: membership.communityId,
          kind: "report.reviewed",
          title: "We reviewed your report",
          body: "Thank you. The moderation team has handled it.",
          dedupeKey: `report-reviewed:${membership.communityId}:${report.target_kind}:${report.target_id}:${reporter.rows[0].reporter_id}`,
        });
      }
      if (input.action === "restrict" || input.action === "ban") {
        await this.moderation.invalidateRestriction(membership.communityId, targetUserId);
      }
      return { ok: true, action: input.action, duplicate: false, expiresAt };
    });
  }

  @Get("communities/:slug/restrictions")
  async listRestrictions(@Param("slug") slug: string, @Req() request: ClusterRequest) {
    const userId = this.userId(request);
    const membership = await this.requireAdmin(slug, userId);
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT restriction.user_id,restriction.restriction,restriction.reason,restriction.expires_at,
              restriction.created_at,restriction.source_action_id,profile.username,
              actor.username AS created_by_username
       FROM communities.member_restrictions restriction
       JOIN users.profiles profile ON profile.id=restriction.user_id
       LEFT JOIN users.profiles actor ON actor.id=restriction.created_by
       WHERE restriction.community_id=$1
         AND restriction.restriction IN ('timeout','banned')
         AND (restriction.expires_at IS NULL OR restriction.expires_at>now())
       ORDER BY restriction.created_at DESC`,
      [membership.communityId],
    );
    return {
      items: result.rows.map(row => ({
        userId: String(row.user_id),
        username: String(row.username ?? ""),
        restriction: String(row.restriction) as "timeout" | "banned",
        reason: String(row.reason ?? ""),
        expiresAt: row.expires_at ? (row.expires_at instanceof Date ? row.expires_at.toISOString() : String(row.expires_at)) : null,
        createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
        createdByUsername: row.created_by_username ? String(row.created_by_username) : null,
      })),
    };
  }

  @Delete("communities/:slug/restrictions/:userId")
  async revokeRestriction(
    @Param("slug") slug: string,
    @Param("userId") targetUserId: string,
    @Query("kind") kindValue: string | undefined,
    @Req() request: ClusterRequest,
  ) {
    const actorId = this.userId(request);
    const membership = await this.requireAdmin(slug, actorId);
    const kind = kindValue === "banned" ? "banned" : "timeout";
    return this.database.transaction(async client => {
      const target = await client.query<{ role: string }>(
        "SELECT role FROM communities.memberships WHERE community_id=$1 AND user_id=$2 FOR UPDATE",
        [membership.communityId, targetUserId],
      );
      if (target.rows[0]?.role === "owner") {
        throw new ApiException(403, "community_forbidden", "Nobody can act on the owner");
      }
      if (membership.role === "admin" && target.rows[0] && target.rows[0].role !== "member") {
        throw new ApiException(403, "community_forbidden", "Only the owner can act on an admin");
      }
      const removed = await client.query(
        `DELETE FROM communities.member_restrictions
         WHERE community_id=$1 AND user_id=$2 AND restriction=$3
         RETURNING source_action_id`,
        [membership.communityId, targetUserId, kind],
      );
      if (!removed.rowCount) throw new ApiException(404, "not_found", "Active restriction not found");
      const sourceActionId = removed.rows[0]?.source_action_id as string | null;
      if (sourceActionId) {
        await client.query(
          "UPDATE moderation.actions SET revoked_at=now(),revoked_by=$1 WHERE id=$2",
          [actorId, sourceActionId],
        );
      }
      await client.query(
        `INSERT INTO moderation.actions
           (id,community_id,actor_id,target_user_id,action,reason,idempotency_key)
         VALUES ($1,$2,$3,$4,'revoke',$5,$6)`,
        [randomUUID(), membership.communityId, actorId, targetUserId, `${kind} lifted`, `revoke:${targetUserId}:${kind}:${Date.now()}`],
      );
      await this.moderation.audit(client, {
        communityId: membership.communityId,
        actorId,
        action: kind === "banned" ? "member.ban_revoked" : "member.restriction_revoked",
        targetKind: "user",
        targetId: targetUserId,
        targetUserId,
      });
      await this.moderation.notify({
        userId: targetUserId,
        communityId: membership.communityId,
        kind: "moderation.revoked",
        title: kind === "banned" ? "Your ban was lifted" : "Your restriction was lifted",
        body: "You can take part in this cluster again.",
        dedupeKey: `moderation-revoked:${membership.communityId}:${targetUserId}:${kind}:${Date.now()}`,
        safetyCritical: true,
      });
      await this.moderation.invalidateRestriction(membership.communityId, targetUserId);
      return { ok: true };
    });
  }

  @Get("communities/:slug/moderation/me")
  async myRestriction(@Param("slug") slug: string, @Req() request: ClusterRequest) {
    const userId = this.userId(request);
    const membership = await this.requireMember(slug, userId);
    const restriction = await this.moderation.restrictionFor(membership.communityId, userId);
    return { restriction };
  }

  @Get("communities/:slug/moderation/audit")
  async auditLog(
    @Param("slug") slug: string,
    @Req() request: ClusterRequest,
    @Query("cursor") cursor?: string,
  ) {
    const userId = this.userId(request);
    const membership = await this.requireAdmin(slug, userId);
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT log.id,log.action,log.target_kind,log.target_id,log.metadata,log.created_at,
              actor.username AS actor_username
       FROM moderation.community_audit_log log
       JOIN users.profiles actor ON actor.id=log.actor_id
       WHERE log.community_id=$1
         AND ($2::text IS NULL OR (log.created_at,log.id) < (
           SELECT previous.created_at,previous.id FROM moderation.community_audit_log previous
           WHERE previous.id=$2 AND previous.community_id=$1
         ))
       ORDER BY log.created_at DESC,log.id DESC LIMIT 51`,
      [membership.communityId, cursor || null],
    );
    const items = result.rows.slice(0, 50).map(row => ({
      id: String(row.id),
      action: String(row.action),
      targetKind: row.target_kind ? String(row.target_kind) : null,
      targetId: row.target_id ? String(row.target_id) : null,
      actorUsername: String(row.actor_username ?? ""),
      metadata: row.metadata ?? {},
      createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    }));
    return { items, nextCursor: result.rows.length > 50 ? String(items.at(-1)?.id) : null };
  }

  @Get("me/notices")
  async listNotices(@Req() request: ClusterRequest) {
    const userId = this.userId(request);
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT id,community_id,kind,title,body,data,read_at,created_at
       FROM notifications.notices WHERE user_id=$1
       ORDER BY created_at DESC,id DESC LIMIT 50`,
      [userId],
    );
    return {
      items: result.rows.map(row => ({
        id: String(row.id),
        communityId: row.community_id ? String(row.community_id) : null,
        kind: String(row.kind),
        title: String(row.title),
        body: String(row.body ?? ""),
        data: row.data ?? {},
        readAt: row.read_at ? (row.read_at instanceof Date ? row.read_at.toISOString() : String(row.read_at)) : null,
        createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
      })),
    };
  }

  @Post("me/notices/:id/read")
  async readNotice(@Param("id") noticeId: string, @Req() request: ClusterRequest) {
    const userId = this.userId(request);
    const result = await this.database.pool.query(
      "UPDATE notifications.notices SET read_at=now() WHERE id=$1 AND user_id=$2 RETURNING id",
      [noticeId, userId],
    );
    if (!result.rowCount) throw new ApiException(404, "not_found", "Notice not found");
    return { ok: true };
  }

  @Post("communities/:slug/platform-reports")
  async platformReport(@Param("slug") slug: string, @Req() request: ClusterRequest, @Body() body: unknown) {
    const reporterId = this.userId(request);
    const input = parseBody(platformReportSchema, body);
    const membership = await this.requireMember(slug, reporterId);
    const limited = await this.rateLimiter.consume("platform-report", reporterId, { limit: 10, windowMs: 60 * 60_000 });
    if (!limited.allowed) {
      throw new ApiException(429, "rate_limited", "Too many reports. Try again later.", null, Math.ceil(limited.retryAfterMs / 1000));
    }
    const id = randomUUID();
    await this.database.pool.query(
      `INSERT INTO moderation.platform_reports
         (id,community_id,reporter_id,target_kind,target_id,reason,note)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        id,
        membership.communityId,
        reporterId,
        input.targetKind,
        input.targetId ?? null,
        cleanText(input.reason, 80),
        cleanText(input.note ?? "", 300),
      ],
    );
    return { id, ok: true };
  }
}
