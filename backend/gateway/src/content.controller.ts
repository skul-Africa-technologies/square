import { randomUUID } from "node:crypto";
import { Body, Controller, Delete, Get, Optional, Param, Patch, Post, Put, Query, Req } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { AuthenticatedUser } from "@square/kernel";
import { ApiException, DatabaseService, RedisRateLimiter } from "@square/kernel";
import { z } from "zod";
import { PublicRankCacheService } from "./public-rank-cache.service";
import { ClusterModerationService } from "./cluster-moderation.service";
import { ClusterGovernanceService } from "./cluster-governance.service";
import { CARD_ATTACHMENT_TOTAL_MAX_BYTES, CARD_MAX_ATTACHMENTS } from "@square/shared";
import { containsMentionAll, type CardAttachmentRow } from "./cards.service";
import { avatarReferenceForId } from "./avatar-media";
import { Logger } from "@nestjs/common";
import { insertOutboxEvent } from "@square/kernel";

type ContentRequest = FastifyRequest & { user?: AuthenticatedUser };

const postSchema = z.object({
  clientMsgId: z.string().min(1).max(128).optional(),
  body: z.string().trim().min(1).max(10_000).optional(),
  content: z.string().trim().min(1).max(10_000).optional(),
  title: z.string().trim().max(200).optional(),
  mediaIds: z.array(z.string().min(1).max(256)).max(CARD_MAX_ATTACHMENTS).optional(),
  replyToId: z.string().min(1).max(256).optional(),
  replyPreview: z.any().optional(),
  pin: z.boolean().optional(),
  commentsEnabled: z.boolean().optional(),
  status: z.enum(["open", "planned", "done"]).optional(),
}).strict().refine(input => Boolean(input.body ?? input.content), {
  path: ["body"],
  message: "Post body is required",
});
const eventSchema = z.object({
  title: z.string().trim().min(1).max(80),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime().optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  place: z.string().trim().max(200).optional(),
  onlineUrl: z.url().refine(value => new URL(value).protocol === "https:").optional(),
  description: z.string().max(1_000).optional(),
  coverUploadId: z.string().max(256).optional(),
}).strict().refine(input => !input.endsAt || Date.parse(input.endsAt) > Date.parse(input.startsAt), {
  path: ["endsAt"],
  message: "Event end must be after its start",
});
const rsvpSchema = z.object({ state: z.enum(["going", "interested", "not_going"]) }).strict();
const entrySchema = z.object({
  title: z.string().trim().min(1).max(200),
  url: z.url().refine(value => ["http:", "https:"].includes(new URL(value).protocol)).optional(),
  description: z.string().max(10_000).optional(),
  tags: z.array(z.string().trim().min(1).max(64)).max(20).optional(),
  deadlineAt: z.iso.datetime().optional(),
}).strict();
const boardItemSchema = z.object({
  title: z.string().trim().min(1).max(200),
  blurb: z.string().max(500).optional(),
  description: z.string().max(10_000).optional(),
  why: z.string().max(2_000).optional(),
  needs: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
  stage: z.enum(["idea", "building", "launched", "looking-for-team", "team-formed", "submitted"]),
}).strict();
const campaignSchema = z.object({
  title: z.string().trim().min(1).max(200),
  goal: z.string().max(2_000).optional(),
  startsAt: z.iso.datetime().optional(),
  endsAt: z.iso.datetime().optional(),
  tasks: z.array(z.object({
    title: z.string().trim().min(1).max(200),
    proofRequired: z.boolean().optional(),
    points: z.number().int().min(0).max(10_000).optional(),
  }).strict()).max(100).optional(),
}).strict().refine(input => !input.startsAt || !input.endsAt || Date.parse(input.endsAt) > Date.parse(input.startsAt), {
  path: ["endsAt"],
  message: "Campaign end must be after its start",
});
const taskCompletionSchema = z.object({ proof: z.string().max(2_000).optional() }).strict().default({});
const projectSchema = z.object({
  title: z.string().trim().min(1).max(200),
  status: z.enum(["idea", "building", "launched"]),
  description: z.string().trim().max(10_000).optional(),
  needs: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
  rolesNeeded: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
}).strict();

function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ApiException(400, "validation_failed", issue?.message ?? "Invalid request", issue?.path.join(".") || null);
  }
  return parsed.data;
}

@Controller()
export class ContentController {
  private readonly logger = new Logger(ContentController.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly publicRanks: PublicRankCacheService,
    @Optional() private readonly limiter?: RedisRateLimiter,
    @Optional() private readonly clusterModeration?: ClusterModerationService,
    @Optional() private readonly clusterGovernance?: ClusterGovernanceService,
  ) {}

  private async limit(userId: string, family: string, limit: number): Promise<void> {
    if (!this.limiter) throw new Error("RedisRateLimiter is required for content mutations");
    const result = await this.limiter.consume(family, userId, { limit, windowMs: 60_000 });
    if (!result.allowed) {
      throw new ApiException(429, "rate_limited", "Too many requests. Try again later.", null, Math.ceil(result.retryAfterMs / 1000));
    }
  }

  private async assetAccess(
    assetId: string,
    userId: string,
    access: "read" | "post" | "member" | "admin",
  ) {
    const result = await this.database.pool.query<{
      role: string | null;
      community_id: string;
      can_read: boolean;
      can_post: boolean;
      can_pin: boolean;
      can_member: boolean;
      allow_member_all: boolean;
    }>(
      `SELECT membership.role,community.id AS community_id,community.allow_member_all,
              (
                (membership.role IS NOT NULL AND membership.role=ANY(asset.can_read_roles))
                OR (membership.role IS NULL AND community.is_public AND asset.is_public)
              ) AND (
                NOT asset.hidden_from_members OR membership.role IN ('owner','admin')
              ) AS can_read,
              (membership.role IS NOT NULL AND membership.role=ANY(asset.can_post_roles))
                AND (NOT asset.hidden_from_members OR membership.role IN ('owner','admin'))
                AND NOT EXISTS (
                  SELECT 1 FROM communities.member_restrictions restriction
                  WHERE restriction.community_id=community.id AND restriction.user_id=membership.user_id
                    AND (restriction.restriction='banned'
                      OR (restriction.restriction='timeout' AND restriction.expires_at>now()))
                ) AS can_post,
              (membership.role IS NOT NULL AND membership.role=ANY(asset.can_pin_roles)) AS can_pin,
              (membership.role IS NOT NULL AND NOT EXISTS (
                SELECT 1 FROM communities.member_restrictions restriction
                WHERE restriction.community_id=community.id AND restriction.user_id=membership.user_id
                  AND (restriction.restriction='banned'
                    OR (restriction.restriction='timeout' AND restriction.expires_at>now()))
              )) AS can_member
       FROM assets.assets asset
       JOIN communities.communities community ON community.id=asset.community_id
       LEFT JOIN communities.memberships membership
         ON membership.community_id=community.id AND membership.user_id=$2
       WHERE asset.id=$1 AND asset.deleted_at IS NULL AND community.deleted_at IS NULL`,
      [assetId, userId],
    );
    const row = result.rows[0];
    if (!row) throw new ApiException(404, "not_found", "Asset not found");
    const allowed = access === "read"
      ? row.can_read
      : access === "post"
        ? row.can_post
        : access === "member"
          ? row.can_member
          : row.role === "owner" || row.role === "admin";
    if (!allowed) {
      if (access === "read") throw new ApiException(404, "not_found", "Asset not found");
      throw new ApiException(403, "asset_forbidden", "You cannot access this asset");
    }
    if (access === "post") {
      await this.clusterModeration?.assertCanInteract(row.community_id, userId);
    }
    return row;
  }

  @Get("assets/:id/posts")
  async listPosts(
    @Param("id") assetId: string,
    @Req() request: ContentRequest,
    @Query("cursor") cursor?: string,
    @Query("after") after?: string,
  ) {
    const pageCursor = cursor ?? after;
    await this.assetAccess(assetId, request.user!.id, "read");
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT p.*,
              CASE WHEN p.moderator_hidden AND COALESCE(membership.role,'') NOT IN ('owner','admin')
                   THEN '' ELSE p.body END AS body,
              m.kind AS card_kind, m.card_tone, m.card_title, m.card_body, m.card_art, m.card_icon, m.card_cta_label, m.card_cta_url, m.mentions_all,
              m.reply_to_id AS reply_to_id,
              reply_message.body AS reply_to_body,
              reply_message.kind AS reply_to_kind,
              reply_message.card_title AS reply_to_card_title,
              reply_message.card_icon AS reply_to_card_icon,
              reply_message.deleted_at AS reply_to_deleted_at,
              (SELECT ma.kind FROM chat.message_attachments ma WHERE ma.message_id = reply_message.id ORDER BY ma.position, ma.created_at LIMIT 1) AS reply_attachment_kind,
              reply_user.username AS reply_author_username,
              reply_user.avatar_id AS reply_author_avatar_id,
              asset.name AS asset_name,
              COALESCE((SELECT array_agg(mention.user_id ORDER BY mention.created_at, mention.user_id)
                        FROM chat.mentions mention WHERE mention.message_id = p.id), '{}') AS mentioned_user_ids,
              u.username AS author_username, u.avatar_id AS author_avatar_id
       FROM feeds.posts p
       JOIN assets.assets asset ON asset.id=p.asset_id
       JOIN users.profiles u ON u.id=p.author_id
       LEFT JOIN communities.memberships membership
         ON membership.community_id=asset.community_id AND membership.user_id=$3
       LEFT JOIN chat.messages m ON m.id=p.id
       LEFT JOIN chat.messages reply_message ON reply_message.id = m.reply_to_id
       LEFT JOIN users.profiles reply_user ON reply_user.id = reply_message.author_id
       WHERE p.asset_id=$1 AND p.deleted_at IS NULL
         AND ($2::text IS NULL OR (p.pinned,p.created_at,p.id) < (
           SELECT previous.pinned,previous.created_at,previous.id
           FROM feeds.posts previous WHERE previous.id=$2 AND previous.asset_id=$1
         ))
       ORDER BY p.pinned DESC,p.created_at DESC,p.id DESC LIMIT 31`,
      [assetId, pageCursor || null, request.user!.id],
    );
    const rows = result.rows.slice(0, 30);
    const ranks = await this.publicRanks.load(rows.map(row => String(row.author_id)));
    const community = await this.database.pool.query<{ name: string; allow_member_cards: boolean; allow_member_all: boolean; can_post_roles: string[]; hidden_from_members: boolean; role: string | null }>(
      `SELECT c.name,c.allow_member_cards,c.allow_member_all,a.can_post_roles,a.hidden_from_members,m.role
       FROM assets.assets a JOIN communities.communities c ON c.id=a.community_id
       LEFT JOIN communities.memberships m ON m.community_id=c.id AND m.user_id=$2
       WHERE a.id=$1`,
      [assetId, request.user!.id],
    );
    const cRow = community.rows[0];
    const memberCountRow = await this.database.pool.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM communities.memberships WHERE community_id = (SELECT community_id FROM assets.assets WHERE id=$1)`,
      [assetId],
    );
    const role = cRow?.role ?? null;
    const canPostHere = Boolean(role && cRow?.can_post_roles.includes(role) && (!cRow.hidden_from_members || role === "owner" || role === "admin"));
    const staff = role === "owner" || role === "admin";
    const cardPermissions = {
      canCreateCard: canPostHere && (staff || Boolean(cRow?.allow_member_cards)),
      canUseAll: Boolean(role && (staff || cRow?.allow_member_all)),
      memberCount: Number(memberCountRow.rows[0]?.n ?? 0),
    };
    const items = await Promise.all(rows.map(async row => {
      const authorAvatar = avatarReferenceForId(row.author_avatar_id);
      const base: Record<string, unknown> = {
        ...row,
        ...(authorAvatar ? { authorAvatar } : {}),
        rank: ranks.get(String(row.author_id)) ?? "nobis",
        cardPermissions,
      };
      delete base.author_avatar_id;
      base.mentionedUserIds = Array.isArray(row.mentioned_user_ids) ? row.mentioned_user_ids.map(String) : [];
      delete base.mentioned_user_ids;
      const kind = row.card_kind === "card" ? "card" : "message";
      base.kind = kind;
      delete base.card_kind;
      {
        const atts = await this.database.pool.query<{ id: string; kind: string; name: string; size_bytes: string; mime: string; storage_url: string; thumb_url: string | null; display_url: string | null; width: number | null; height: number | null }>(
          "SELECT id,kind,name,size_bytes::text AS size_bytes,mime,storage_url,thumb_url,display_url,width,height FROM chat.message_attachments WHERE message_id=$1 ORDER BY position,created_at",
          [String(row.id)],
        );
        const mappedAtts = atts.rows.map(att => ({
            id: att.id,
            kind: att.kind,
            name: att.name,
            sizeBytes: Number(att.size_bytes),
            mime: att.mime,
            url: att.storage_url,
            ...(att.thumb_url ? { thumbUrl: att.thumb_url } : {}),
            ...(att.display_url ? { displayUrl: att.display_url } : {}),
            ...(att.width ? { width: att.width } : {}),
            ...(att.height ? { height: att.height } : {}),
          }));
        if (kind !== "card" && mappedAtts.length > 0) {
          base.attachments = mappedAtts;
        }
        if (kind === "card") {
        base.card = {
          tone: row.card_tone,
          title: row.card_title ?? row.title ?? "",
          body: row.card_body ?? row.body ?? "",
          art: row.card_art ?? null,
          icon: row.card_icon ?? null,
          ctaLabel: row.card_cta_label ?? null,
          ctaUrl: row.card_cta_url ?? null,
          attachments: mappedAtts,
        };
        base.assetName = (row as { asset_name?: string }).asset_name ?? assetId;
        base.communityName = cRow?.name ?? "";
        base.mentionsAll = Boolean(row.mentions_all);
        }
      }
      if (row.reply_to_id) {
        const replyAvatar = avatarReferenceForId(row.reply_author_avatar_id);
        const replyKind = row.reply_to_kind === "card" ? "card" : "message";
        const replyDeleted = Boolean(row.reply_to_deleted_at);
        let snippet = "";
        if (!replyDeleted) {
          if (replyKind === "card") {
            snippet = String(row.reply_to_card_title ?? "").slice(0, 80);
          } else {
            const body = String(row.reply_to_body ?? "").trim();
            if (body) {
              snippet = body.slice(0, 80);
            } else if (row.reply_attachment_kind === "image") {
              snippet = "Photo";
            } else if (row.reply_attachment_kind === "file") {
              snippet = "File";
            } else {
              snippet = "Message";
            }
          }
        }
        base.replyToId = String(row.reply_to_id);
        base.replyPreview = {
          id: String(row.reply_to_id),
          kind: replyKind,
          authorUsername: row.reply_author_username ?? "unknown",
          rank: "nobis",
          ...(replyAvatar ? { authorAvatar: replyAvatar } : {}),
          ...(row.reply_to_card_icon ? { icon: row.reply_to_card_icon } : {}),
          snippet,
          deleted: replyDeleted,
        };
      }
      return base;
    }));
    return { items, page: { next: result.rows.length > 30 ? result.rows[29].id : null, prev: null } };
  }

  @Post("assets/:id/posts")
  async createPost(@Param("id") assetId: string, @Req() request: ContentRequest, @Body() body: unknown) {
    const input = parseBody(postSchema, body);
    await this.limit(request.user!.id, "post-create", 20);
    const access = await this.assetAccess(assetId, request.user!.id, "post");
    if (input.pin && !access.can_pin) {
      throw new ApiException(403, "asset_forbidden", "Only admins can pin posts");
    }
    const text = input.body ?? input.content!;
    const id = randomUUID();
    const precheck =
      (await this.clusterGovernance?.precheck({
        communityId: access.community_id,
        userId: request.user!.id,
        role: access.role as "owner" | "admin" | "member" | null,
        assetId,
        messageId: id,
        messageKind: "feed",
        text,
      })) ?? null;
    if (precheck?.blocked) {
      throw new ApiException(400, precheck.blocked.code, precheck.blocked.message);
    }
    const staffRole = access.role === "owner" || access.role === "admin";
    const notifyAll = containsMentionAll(text) && (staffRole || Boolean((access as { allow_member_all?: boolean }).allow_member_all));
    if (notifyAll) {
      const hourCount = await this.database.pool.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM chat.messages WHERE author_id=$1 AND mentions_all=true AND asset_id IN (SELECT id FROM assets.assets WHERE community_id=$2) AND created_at > now() - interval '1 hour'`,
        [request.user!.id, access.community_id],
      );
      const hours = Number(hourCount.rows[0]?.n ?? 0);
      if (staffRole && hours >= 10) throw new ApiException(429, "all_rate_limited", "You can use @all 10 times per hour here");
      if (!staffRole) {
        if (hours >= 1) throw new ApiException(429, "all_rate_limited", "You can use @all once per hour here");
        const dayCount = await this.database.pool.query<{ n: string }>(
          `SELECT count(*)::text AS n FROM chat.messages WHERE author_id=$1 AND mentions_all=true AND asset_id IN (SELECT id FROM assets.assets WHERE community_id=$2) AND created_at > now() - interval '1 day'`,
          [request.user!.id, access.community_id],
        );
        if (Number(dayCount.rows[0]?.n ?? 0) >= 3) throw new ApiException(429, "all_rate_limited", "You can use @all up to 3 times a day here");
      }
    }
    const mediaIds = [...new Set(input.mediaIds ?? [])];
    if (input.replyToId) {
      const target = await this.database.pool.query<{ id: string }>(
        "SELECT id FROM chat.messages WHERE id=$1 AND asset_id=$2 AND deleted_at IS NULL",
        [input.replyToId, assetId],
      );
      if (!target.rows[0]) {
        throw new ApiException(400, "validation_failed", "Reply target not found in this asset", "replyToId");
      }
    }
    await this.database.transaction(async (client) => {
      const claimed: CardAttachmentRow[] = [];
      if (mediaIds.length > 0) {
        const found = await client.query<CardAttachmentRow>(
          `SELECT id,kind,name,size_bytes::text AS size_bytes,mime,storage_url,thumb_url,display_url,width,height
           FROM chat.message_attachments
           WHERE id=ANY($1::text[]) AND uploader_id=$2 AND message_id IS NULL
           FOR UPDATE`,
          [mediaIds, request.user!.id],
        );
        if (found.rows.length !== mediaIds.length) {
          throw new ApiException(400, "validation_failed", "An attachment is missing, already used, or not yours", "mediaIds");
        }
        let totalBytes = 0;
        for (const att of found.rows) {
          totalBytes += Number(att.size_bytes);
          if (att.kind !== "image" && att.kind !== "file") {
            throw new ApiException(400, "validation_failed", "An attachment is not valid", "mediaIds");
          }
        }
        if (totalBytes > CARD_ATTACHMENT_TOTAL_MAX_BYTES) {
          throw new ApiException(400, "validation_failed", "Attachments total more than 25 MB", "mediaIds");
        }
        claimed.push(...found.rows);
      }
      await client.query(
        "INSERT INTO feeds.posts (id,asset_id,author_id,title,body,media_ids,pinned,comments_enabled,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [id, assetId, request.user!.id, input.title ?? null, text,
          mediaIds, input.pin ?? false, input.commentsEnabled ?? true, input.status ?? null],
      );
      if (claimed.length > 0 || notifyAll || input.replyToId) {
        const seqRow = await client.query<{ seq: string }>("SELECT COALESCE(max(seq),0)::text AS seq FROM chat.messages WHERE asset_id=$1", [assetId]);
        const seq = Number(seqRow.rows[0]?.seq ?? 0) + 1;
        await client.query(
          `INSERT INTO chat.messages (id,asset_id,author_id,body,content,reply_to_id,seq,mentions_all,created_at) VALUES ($1,$2,$3,$4,$4,$5,$6,$7,now())`,
          [id, assetId, request.user!.id, text, input.replyToId ?? null, seq, notifyAll],
        );
      }
      if (claimed.length > 0) {
        for (const [index, att] of claimed.entries()) {
          await client.query(
            "UPDATE chat.message_attachments SET message_id=$1,used_at=now(),position=$2 WHERE id=$3 AND message_id IS NULL",
            [id, index, att.id],
          );
        }
      }
      if (notifyAll) {
        await insertOutboxEvent(client, {
          id: randomUUID(), type: "mention.all", version: 1, timestamp: new Date().toISOString(),
          actor: String(request.user!.id), data: { messageId: id, assetId, communityId: access.community_id, kind: "message" },
        });
      }
    });
    if (precheck && precheck.findings.length > 0) {
      await this.clusterGovernance?.finalize(precheck.findings, {
        communityId: access.community_id,
        userId: request.user!.id,
        role: access.role as "owner" | "admin" | "member" | null,
        assetId,
        messageId: id,
        messageKind: "feed",
        text,
      });
    }
    const ranks = await this.publicRanks.load([request.user!.id]);
    this.logger.log(`message.created source=client kind=post messageId=${id} assetId=${assetId} authorId=${request.user!.id} mentionsAll=${notifyAll}`);
    const authorRow = await this.database.pool.query<{ avatar_id: string | null }>(
      "SELECT avatar_id FROM users.profiles WHERE id=$1",
      [request.user!.id],
    );
    const authorAvatar = avatarReferenceForId(authorRow.rows[0]?.avatar_id);
    return {
      id,
      assetId,
      authorId: request.user!.id,
      ...(authorAvatar ? { authorAvatar } : {}),
      rank: ranks.get(request.user!.id) ?? "nobis",
      body: text,
      title: input.title ?? null,
      ...(input.replyToId ? { replyToId: input.replyToId } : {}),
      ...(input.replyPreview ? { replyPreview: input.replyPreview } : {}),
    };
  }

  @Get("assets/:id/events")
  async listEvents(@Param("id") assetId: string, @Req() request: ContentRequest) {
    await this.assetAccess(assetId, request.user!.id, "read");
    const result = await this.database.pool.query(
      "SELECT * FROM events.events WHERE asset_id=$1 AND cancelled_at IS NULL ORDER BY starts_at",
      [assetId],
    );
    return { items: result.rows, page: { next: null, prev: null } };
  }

  @Post("assets/:id/events")
  async createEvent(@Param("id") assetId: string, @Req() request: ContentRequest, @Body() body: unknown) {
    const input = parseBody(eventSchema, body);
    await this.limit(request.user!.id, "event-create", 10);
    await this.assetAccess(assetId, request.user!.id, "post");
    const id = randomUUID();
    await this.database.pool.query(
      `INSERT INTO events.events (id,asset_id,creator_id,title,starts_at,ends_at,timezone,place,online_url,description,cover_upload_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [id, assetId, request.user!.id, input.title, input.startsAt,
        input.endsAt ?? null, input.timezone ?? "Africa/Lagos", input.place ?? null,
        input.onlineUrl ?? null, input.description ?? null, input.coverUploadId ?? null],
    );
    return { id, title: input.title, startsAt: input.startsAt };
  }

  @Put("events/:id/rsvp")
  async rsvp(@Param("id") eventId: string, @Req() request: ContentRequest, @Body() body: unknown) {
    const { state } = parseBody(rsvpSchema, body);
    await this.limit(request.user!.id, "event-rsvp", 30);
    const event = await this.database.pool.query<{ asset_id: string }>(
      "SELECT asset_id FROM events.events WHERE id=$1 AND cancelled_at IS NULL",
      [eventId],
    );
    if (!event.rows[0]) throw new ApiException(404, "not_found", "Event not found");
    await this.assetAccess(event.rows[0].asset_id, request.user!.id, "member");
    await this.database.pool.query(
      `INSERT INTO events.rsvps (event_id,user_id,state) VALUES ($1,$2,$3)
       ON CONFLICT (event_id,user_id) DO UPDATE SET state=$3,updated_at=now()`,
      [eventId, request.user?.id, state],
    );
    return { ok: true };
  }

  @Put("events/:id")
  async updateEvent(@Param("id") eventId: string, @Req() request: ContentRequest, @Body() body: unknown) {
    const input = parseBody(eventSchema.partial(), body);
    const event = await this.database.pool.query<{ asset_id: string }>(
      "SELECT asset_id FROM events.events WHERE id=$1",
      [eventId],
    );
    if (!event.rows[0]) throw new ApiException(404, "not_found", "Event not found");
    await this.assetAccess(event.rows[0].asset_id, request.user!.id, "admin");
    await this.database.pool.query(
      `UPDATE events.events SET title=COALESCE($2,title), starts_at=COALESCE($3,starts_at), ends_at=$4, timezone=COALESCE($5,timezone), place=$6, online_url=$7, description=$8, cover_upload_id=$9 WHERE id=$1`,
      [eventId, input.title ?? null, input.startsAt ?? null, input.endsAt ?? null, input.timezone ?? null, input.place ?? null, input.onlineUrl ?? null, input.description ?? null, input.coverUploadId ?? null],
    );
    return { ok: true };
  }

  @Put("events/:id/cancel")
  async cancelEvent(@Param("id") eventId: string, @Req() request: ContentRequest) {
    const event = await this.database.pool.query<{ asset_id: string }>(
      "SELECT asset_id FROM events.events WHERE id=$1",
      [eventId],
    );
    if (!event.rows[0]) throw new ApiException(404, "not_found", "Event not found");
    await this.assetAccess(event.rows[0].asset_id, request.user!.id, "admin");
    await this.database.pool.query("UPDATE events.events SET cancelled_at=now() WHERE id=$1", [eventId]);
    return { ok: true };
  }

  @Delete("events/:id")
  async deleteEvent(@Param("id") eventId: string, @Req() request: ContentRequest) {
    const event = await this.database.pool.query<{ asset_id: string }>(
      "SELECT asset_id FROM events.events WHERE id=$1",
      [eventId],
    );
    if (!event.rows[0]) throw new ApiException(404, "not_found", "Event not found");
    await this.assetAccess(event.rows[0].asset_id, request.user!.id, "admin");
    await this.database.pool.query("DELETE FROM events.events WHERE id=$1", [eventId]);
    return { ok: true };
  }

  @Get("assets/:id/entries")
  async listEntries(@Param("id") assetId: string, @Req() request: ContentRequest) {
    await this.assetAccess(assetId, request.user!.id, "read");
    const result = await this.database.pool.query(
      "SELECT * FROM lists.entries WHERE asset_id=$1 AND deleted_at IS NULL ORDER BY pinned DESC,created_at DESC LIMIT 100",
      [assetId],
    );
    return { items: result.rows, page: { next: null, prev: null } };
  }

  @Post("assets/:id/entries")
  async createEntry(@Param("id") assetId: string, @Req() request: ContentRequest, @Body() body: unknown) {
    const input = parseBody(entrySchema, body);
    await this.limit(request.user!.id, "entry-create", 20);
    await this.assetAccess(assetId, request.user!.id, "post");
    const id = randomUUID();
    await this.database.pool.query(
      "INSERT INTO lists.entries (id,asset_id,author_id,title,url,description,tags,deadline_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
      [id, assetId, request.user!.id, input.title, input.url ?? null,
        input.description ?? null, input.tags ?? [], input.deadlineAt ?? null],
    );
    return { id, assetId, title: input.title };
  }

  @Put("entries/:id/save")
  async saveEntry(@Param("id") entryId: string, @Req() request: ContentRequest) {
    const entry = await this.database.pool.query<{ asset_id: string }>(
      "SELECT asset_id FROM lists.entries WHERE id=$1 AND deleted_at IS NULL",
      [entryId],
    );
    if (!entry.rows[0]) throw new ApiException(404, "not_found", "Entry not found");
    await this.assetAccess(entry.rows[0].asset_id, request.user!.id, "member");
    await this.database.pool.query(
      "INSERT INTO lists.saves (entry_id,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING",
      [entryId, request.user!.id],
    );
    return { ok: true };
  }

  @Get("assets/:id/items")
  async listBoardItems(@Param("id") assetId: string, @Req() request: ContentRequest) {
    await this.assetAccess(assetId, request.user!.id, "read");
    const result = await this.database.pool.query(
      "SELECT * FROM boards.items WHERE asset_id=$1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 100",
      [assetId],
    );
    return { items: result.rows, page: { next: null, prev: null } };
  }

  @Post("assets/:id/items")
  async createBoardItem(@Param("id") assetId: string, @Req() request: ContentRequest, @Body() body: unknown) {
    const input = parseBody(boardItemSchema, body);
    await this.limit(request.user!.id, "board-item-create", 20);
    await this.assetAccess(assetId, request.user!.id, "post");
    const id = randomUUID();
    await this.database.pool.query(
      "INSERT INTO boards.items (id,asset_id,owner_id,title,blurb,description,why,needs,stage) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [id, assetId, request.user!.id, input.title, input.blurb ?? null,
        input.description ?? null, input.why ?? null, input.needs ?? [], input.stage],
    );
    return { id, assetId, title: input.title, stage: input.stage };
  }

  @Delete("assets/:id/items/:itemId")
  async deleteBoardItem(
    @Param("id") assetId: string,
    @Param("itemId") itemId: string,
    @Req() request: ContentRequest,
  ) {
    const item = await this.database.pool.query<{ owner_id: string }>(
      "SELECT owner_id FROM boards.items WHERE id=$1 AND asset_id=$2 AND deleted_at IS NULL",
      [itemId, assetId],
    );
    if (!item.rows[0]) throw new ApiException(404, "not_found", "Board item not found");
    const access = await this.assetAccess(assetId, request.user!.id, "member");
    if (item.rows[0].owner_id !== request.user!.id && access.role !== "owner" && access.role !== "admin") {
      throw new ApiException(403, "asset_forbidden", "You cannot delete this board item");
    }
    await this.database.pool.query(
      "UPDATE boards.items SET deleted_at=now() WHERE id=$1 AND asset_id=$2 AND deleted_at IS NULL",
      [itemId, assetId],
    );
    return { ok: true };
  }

  @Get("assets/:id/projects")
  async listProjects(@Param("id") assetId: string, @Req() request: ContentRequest) {
    await this.assetAccess(assetId, request.user!.id, "read");
    const result = await this.database.pool.query(
      "SELECT * FROM projects.projects WHERE asset_id=$1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 100",
      [assetId],
    );
    return result.rows;
  }

  @Post("assets/:id/projects")
  async createProject(@Param("id") assetId: string, @Req() request: ContentRequest, @Body() body: unknown) {
    const input = parseBody(projectSchema, body);
    await this.limit(request.user!.id, "project-create", 20);
    await this.assetAccess(assetId, request.user!.id, "post");
    const id = randomUUID();
    await this.database.pool.query(
      `INSERT INTO projects.projects
       (id,asset_id,owner_id,title,status,description,needs,roles_needed)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [id, assetId, request.user!.id, input.title, input.status, input.description ?? "", input.needs ?? [], input.rolesNeeded ?? []],
    );
    return {
      id,
      assetId,
      title: input.title,
      status: input.status,
      description: input.description ?? "",
      needs: input.needs ?? [],
      teamCount: 1,
      team: [],
      milestones: [],
      rolesNeeded: input.rolesNeeded ?? [],
      updates: [],
    };
  }

  @Post("assets/:id/campaigns")
  async createCampaign(@Param("id") assetId: string, @Req() request: ContentRequest, @Body() body: unknown) {
    const input = parseBody(campaignSchema, body);
    const access = await this.assetAccess(assetId, request.user!.id, "post");
    if (access.role !== "owner" && access.role !== "admin") {
      throw new ApiException(403, "asset_forbidden", "Only admins can create campaigns");
    }
    const id = randomUUID();
    await this.database.transaction(async client => {
      await client.query(
        "INSERT INTO campaigns.campaigns (id,asset_id,creator_id,title,goal,starts_at,ends_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
        [id, assetId, request.user!.id, input.title, input.goal ?? null, input.startsAt ?? null, input.endsAt ?? null],
      );
      for (const task of input.tasks ?? []) {
        await client.query(
          "INSERT INTO campaigns.tasks (id,campaign_id,title,proof_required,points) VALUES ($1,$2,$3,$4,$5)",
          [randomUUID(), id, task.title, task.proofRequired ?? false, task.points ?? 10],
        );
      }
    });
    return { id, assetId, title: input.title };
  }

  @Get("assets/:id/campaigns")
  async listCampaigns(@Param("id") assetId: string, @Req() request: ContentRequest) {
    await this.assetAccess(assetId, request.user!.id, "read");
    const result = await this.database.pool.query(
      "SELECT * FROM campaigns.campaigns WHERE asset_id=$1 AND ended_at IS NULL ORDER BY created_at DESC LIMIT 100",
      [assetId],
    );
    return { items: result.rows, page: { next: null, prev: null } };
  }

  @Post("campaigns/:id/join")
  async joinCampaign(@Param("id") campaignId: string, @Req() request: ContentRequest) {
    const campaign = await this.database.pool.query<{ asset_id: string }>(
      "SELECT asset_id FROM campaigns.campaigns WHERE id=$1 AND ended_at IS NULL",
      [campaignId],
    );
    if (!campaign.rows[0]) throw new ApiException(404, "not_found", "Campaign not found");
    await this.assetAccess(campaign.rows[0].asset_id, request.user!.id, "member");
    await this.database.pool.query(
      "INSERT INTO campaigns.participants (campaign_id,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING",
      [campaignId, request.user!.id],
    );
    return { ok: true };
  }

  @Post("tasks/:id/complete")
  async completeTask(@Param("id") taskId: string, @Req() request: ContentRequest, @Body() body: unknown) {
    const input = parseBody(taskCompletionSchema, body);
    const task = await this.database.pool.query<{ asset_id: string; campaign_id: string }>(
      `SELECT campaign.asset_id,campaign.id AS campaign_id
       FROM campaigns.tasks task
       JOIN campaigns.campaigns campaign ON campaign.id=task.campaign_id
       WHERE task.id=$1 AND task.deleted_at IS NULL AND campaign.ended_at IS NULL`,
      [taskId],
    );
    if (!task.rows[0]) throw new ApiException(404, "not_found", "Campaign task not found");
    await this.assetAccess(task.rows[0].asset_id, request.user!.id, "member");
    const participant = await this.database.pool.query(
      "SELECT 1 FROM campaigns.participants WHERE campaign_id=$1 AND user_id=$2",
      [task.rows[0].campaign_id, request.user!.id],
    );
    if (!participant.rowCount) throw new ApiException(403, "campaign_forbidden", "Join the campaign before completing tasks");
    await this.database.pool.query(
      `INSERT INTO campaigns.completions (id,task_id,user_id,proof,status)
       VALUES ($1,$2,$3,$4,'pending') ON CONFLICT (task_id,user_id) DO NOTHING`,
      [randomUUID(), taskId, request.user!.id, input.proof ?? null],
    );
    return { ok: true };
  }
}
