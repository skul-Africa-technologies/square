import { randomUUID } from "node:crypto";
import { Body, Controller, Delete, Get, Inject, Logger, Optional, Param, Patch, Post, Query, Req, Res } from "@nestjs/common";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { AuthenticatedUser, BackendConfig } from "@square/kernel";
import { ApiException, DatabaseService, RedisRateLimiter, RedisService } from "@square/kernel";
import {
  apiOkResponseSchema,
  dmConversationsResponseSchema,
  dmStartRequestSchema,
  dmStartResponseSchema,
  dmMessagesPageSchema,
  dmMessageSchema,
  MAX_MENTIONS,
  DM_MAX_PAGE,
  dmMessageQuerySchema,
  mentionRecordSchema,
  mentionableMembersPageSchema,
  mentionableQuerySchema,
  mentionSeenRequestSchema,
  unreadSummarySchema,
} from "@square/shared";
import { z } from "zod";
import { BACKEND_CONFIG } from "./tokens";
import { PublicRankCacheService } from "./public-rank-cache.service";
import { avatarReferenceForId } from "./avatar-media";
import { PresenceService } from "./presence.service";
import { containsMentionAll } from "./cards.service";
import { insertOutboxEvent } from "@square/kernel";
import { ClusterModerationService } from "./cluster-moderation.service";
import { ClusterGovernanceService, type PrecheckResult } from "./cluster-governance.service";

type ConversationRequest = FastifyRequest & { user?: AuthenticatedUser };

const sendMessageSchema = z.object({
  body: z.string().max(2000).optional(),
  text: z.string().max(2000).optional(),
  clientMsgId: z.string().min(1).max(128).optional(),
  replyToId: z.string().min(1).max(128).optional(),
  replyPreview: z.unknown().optional(),
}).strict();
const readCursorSchema = z.object({ seq: z.number().int().nonnegative().safe().optional() }).strict().default({});
function parseSendMessage(body: unknown) {
  if (body && typeof body === "object" && !Array.isArray(body)) {
    const bodyText = "body" in body ? body.body : undefined;
    const text = "text" in body ? body.text : undefined;
    if ([bodyText, text].some(value => typeof value === "string" && value.length > 2000)) {
      throw new ApiException(400, "message_too_long", "Invalid message");
    }
  }
  return sendMessageSchema.parse(body);
}

function mentionRows(text: string) {
  const mentions = [...text.matchAll(/(?:^|[^A-Za-z0-9_])@([A-Za-z][A-Za-z0-9_-]{1,63})/g)]
    .map(match => match[1].toLowerCase())
    .filter(name => name !== "all")
    .filter((name, index, all) => all.indexOf(name) === index);
  if (mentions.length > MAX_MENTIONS) {
    throw new ApiException(400, "too_many_mentions", `A message can mention at most ${MAX_MENTIONS} people`);
  }
  return mentions;
}

@Controller()
export class ConversationController {
  private readonly logger = new Logger(ConversationController.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
    @Inject(BACKEND_CONFIG) private readonly config: Pick<
      BackendConfig,
      "DM_ENABLED" | "DM_FIRST_PAGE" | "DM_OLDER_PAGE" | "DM_MAX_PAGE"
    >,
    private readonly publicRanks: PublicRankCacheService,
    @Optional() private readonly rateLimiter?: RedisRateLimiter,
    @Optional() private readonly presence?: PresenceService,
    @Optional() private readonly clusterModeration?: ClusterModerationService,
    @Optional() private readonly clusterGovernance?: ClusterGovernanceService,
  ) {}

  private assertDirectMessagesEnabled() {
    if (!this.config.DM_ENABLED) throw new ApiException(403, "dm_closed", "Direct messages are unavailable");
  }

  private async consumeWriteLimit(userId: string, family: string, limit = 30): Promise<void> {
    if (!this.rateLimiter) return;
    const result = await this.rateLimiter.consume(family, userId, { limit, windowMs: 60_000 });
    if (!result.allowed) {
      throw new ApiException(429, "rate_limited", "Too many requests", null, Math.ceil(result.retryAfterMs / 1000));
    }
  }

  private async assertDmAllowed(senderId: string, peerId: string): Promise<void> {
    const blocked = await this.database.pool.query(
      `SELECT 1 FROM users.blocks
       WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)
       LIMIT 1`,
      [senderId, peerId],
    );
    if (blocked.rowCount) throw new ApiException(403, "dm_blocked", "You can't message this user");
    const policy = await this.database.pool.query<{ dm_privacy: string }>(
      "SELECT dm_privacy FROM users.profiles WHERE id=$1 AND deleted_at IS NULL",
      [peerId],
    );
    const value = policy.rows[0]?.dm_privacy ?? "shared";
    if (value === "none") throw new ApiException(403, "dm_closed", "This user does not accept direct messages");
    if (value === "everyone") return;
    const shared = await this.database.pool.query(
      `SELECT 1
       FROM communities.memberships mine
       JOIN communities.memberships theirs ON theirs.community_id=mine.community_id
       WHERE mine.user_id=$1 AND theirs.user_id=$2
       LIMIT 1`,
      [senderId, peerId],
    );
    if (!shared.rowCount) throw new ApiException(403, "dm_closed", "This user only accepts DMs from people in shared clusters");
  }

  @Get("me/unread")
  async unreadSummary(@Req() request: ConversationRequest) {
    const userId = request.user?.id;
    if (!userId) throw new ApiException(401, "unauthenticated", "Sign in to continue");

    const [assets, dm] = await Promise.all([
      this.database.pool.query<{ assetId: string; communityId: string; unread: number; mentions: number }>(
        `SELECT asset.id AS "assetId",
               asset.community_id AS "communityId",
                (COUNT(message.id) FILTER (
                  WHERE message.author_id<>$1 AND message.seq>COALESCE(cursor.seq,0)
                ))::int AS unread,
                (COUNT(DISTINCT mention.id) FILTER (
                  WHERE mention.seen_at IS NULL AND message.author_id<>$1
                    AND message.seq>COALESCE(cursor.seq,0)
                ))::int AS mentions
         FROM assets.assets asset
         JOIN communities.communities community ON community.id=asset.community_id
         JOIN communities.memberships membership
           ON membership.community_id=asset.community_id AND membership.user_id=$1
         LEFT JOIN chat.read_cursors cursor ON cursor.asset_id=asset.id AND cursor.user_id=$1
         LEFT JOIN chat.messages message ON message.asset_id=asset.id AND message.deleted_at IS NULL
         LEFT JOIN chat.mentions mention ON mention.message_id=message.id AND mention.user_id=$1
         WHERE asset.deleted_at IS NULL AND community.deleted_at IS NULL
           AND membership.role=ANY(asset.can_read_roles)
           AND (NOT asset.hidden_from_members OR membership.role IN ('owner','admin'))
         GROUP BY asset.id,cursor.seq`,
        [userId],
      ),
      this.database.pool.query<{ unread: number; mentions: number }>(
        `SELECT
           (COUNT(message.id) FILTER (
             WHERE message.author_id<>$1 AND message.seq>COALESCE(cursor.seq,0)
           ))::int AS unread,
           (COUNT(DISTINCT mention.id) FILTER (
             WHERE mention.seen_at IS NULL AND message.author_id<>$1
               AND message.seq>COALESCE(cursor.seq,0)
           ))::int AS mentions
         FROM dm.participants participant
         LEFT JOIN dm.read_cursors cursor
           ON cursor.conversation_id=participant.conversation_id AND cursor.user_id=$1
         LEFT JOIN dm.messages message
           ON message.conversation_id=participant.conversation_id AND message.deleted_at IS NULL
         LEFT JOIN dm.mentions mention
           ON mention.message_id=message.id AND mention.user_id=$1
         JOIN dm.conversations conversation
           ON conversation.id=participant.conversation_id
          AND conversation.last_message_id IS NOT NULL
         WHERE participant.user_id=$1`,
        [userId],
      ),
    ]);

    return unreadSummarySchema.parse({
      dm: dm.rows[0] ?? { unread: 0, mentions: 0 },
      assets: assets.rows.filter((asset) => asset.unread > 0),
    });
  }

  @Get("assets/:id/messages")
  async chatMessages(@Param("id") assetId: string, @Req() request: ConversationRequest,
    @Query("before") before?: string, @Query("limit") limitValue?: string) {
    const limit = Math.min(100, Math.max(1, Number(limitValue || 30)));
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT m.id,m.asset_id,m.author_id,m.body,COALESCE(m.body,m.content,'') AS content,
              m.reply_to_id,m.seq,m.created_at,m.edited_at,m.deleted_at,m.solved_at,
              p.username AS author_username,p.avatar_id AS author_avatar
       FROM chat.messages m
       JOIN users.profiles p ON p.id=m.author_id
       JOIN assets.assets a ON a.id=m.asset_id
       JOIN communities.communities community ON community.id=a.community_id
       LEFT JOIN communities.memberships membership ON membership.community_id=a.community_id AND membership.user_id=$2
       WHERE m.asset_id=$1 AND m.deleted_at IS NULL AND a.deleted_at IS NULL
         AND ($3::text IS NULL OR (m.seq,m.id) < (
           SELECT cursor.seq,cursor.id FROM chat.messages cursor
           WHERE cursor.id=$3 AND cursor.asset_id=$1
         ))
         AND (
           (membership.role IS NOT NULL AND a.can_read_roles @> ARRAY[membership.role])
           OR (membership.role IS NULL AND community.is_public AND a.is_public)
         )
         AND (NOT a.hidden_from_members OR membership.role IN ('owner','admin'))
         AND community.deleted_at IS NULL
       ORDER BY m.seq DESC,m.id DESC LIMIT $4`,
      [assetId, request.user?.id, before || null, limit],
    );
    const ranks = await this.publicRanks.load(result.rows.map(row => String(row.author_id)));
    const items = result.rows.map(row => {
      const authorAvatar = avatarReferenceForId(row.author_avatar);
      const item: Record<string, unknown> = { ...row, rank: ranks.get(String(row.author_id)) ?? "nobis" };
      delete item.author_avatar;
      if (authorAvatar) item.authorAvatar = authorAvatar;
      return item;
    });
    return { items, page: { next: result.rows.at(-1)?.id ?? null, prev: null } };
  }

  @Post("assets/:id/messages")
  async sendChat(@Param("id") assetId: string, @Req() request: ConversationRequest, @Body() body: unknown, @Res({ passthrough: true }) reply?: FastifyReply) {
    const timingStart = performance.now();
    const input = parseSendMessage(body);
    const text = input.body ?? input.text ?? "";
    if (!text.trim()) throw new ApiException(400, "validation_failed", "Message is required", "body");
    const names = mentionRows(text);
    const wantsAll = containsMentionAll(text);
    await this.consumeWriteLimit(String(request.user?.id ?? ""), "chat-send", 30);
    const clientMsgId = input.clientMsgId ?? randomUUID();
    const pending: { result: PrecheckResult | null } = { result: null };
    let communityId = "";
    const message = await this.database.transaction(async (client) => {
      const access = await client.query<{ can_post_roles: string[]; role: string | null; hidden_from_members: boolean; community_id: string; allow_member_all: boolean }>(
        `SELECT a.can_post_roles,m.role,a.hidden_from_members,c.id AS community_id,c.allow_member_all
         FROM assets.assets a
         JOIN communities.communities c ON c.id=a.community_id
         LEFT JOIN communities.memberships m ON m.community_id=c.id AND m.user_id=$2
         WHERE a.id=$1 AND a.deleted_at IS NULL AND c.deleted_at IS NULL`,
        [assetId, request.user?.id],
      );
      const row = access.rows[0];
      if (
        !row ||
        !row.role ||
        !row.can_post_roles.includes(row.role) ||
        (row.hidden_from_members && !["owner", "admin"].includes(row.role))
      ) {
        throw new ApiException(403, "asset_forbidden", "You cannot post here");
      }
      await this.clusterModeration?.assertCanInteract(row.community_id, String(request.user?.id ?? ""));
      communityId = row.community_id;

      const existing = await client.query<Record<string, unknown>>(
        "SELECT * FROM chat.messages WHERE asset_id=$1 AND client_msg_id=$2",
        [assetId, clientMsgId],
      );
      if (existing.rows[0]) {
        if (existing.rows[0].author_id !== request.user?.id) {
          throw new ApiException(409, "conflict", "Message id was already used");
        }
        return existing.rows[0];
      }
      if (input.replyToId) {
        const reply = await client.query(
          "SELECT 1 FROM chat.messages WHERE id=$1 AND asset_id=$2 AND deleted_at IS NULL",
          [input.replyToId, assetId],
        );
        if (!reply.rowCount) throw new ApiException(404, "not_found", "Reply target not found");
      }
      const precheck =
        (await this.clusterGovernance?.precheck({
          communityId: row.community_id,
          userId: String(request.user?.id ?? ""),
          role: row.role as "owner" | "admin" | "member" | null,
          assetId,
          messageId: clientMsgId,
          messageKind: "chat",
          text,
        })) ?? null;
      if (precheck?.blocked) {
        throw new ApiException(400, precheck.blocked.code, precheck.blocked.message);
      }
      pending.result = precheck;
      const seq = Number(await this.redis.client.hincrby(`seq:${assetId}`, "seq", 1));
      const id = randomUUID();
      // @all is parsed server-side; disallowed users' text stays plain.
      const staffRole = row.role === "owner" || row.role === "admin";
      const notifyAll = wantsAll && (staffRole || row.allow_member_all);
      if (notifyAll) {
        const hourCount = await client.query<{ n: string }>(
          `SELECT count(*)::text AS n FROM chat.messages
           WHERE author_id=$1 AND mentions_all=true AND asset_id IN (
             SELECT id FROM assets.assets WHERE community_id=$2
           ) AND created_at > now() - interval '1 hour'`,
          [request.user?.id, row.community_id],
        );
        const hours = Number(hourCount.rows[0]?.n ?? 0);
        if (staffRole && hours >= 10) {
          throw new ApiException(429, "all_rate_limited", "You can use @all 10 times per hour here");
        }
        if (!staffRole) {
          if (hours >= 1) {
            throw new ApiException(429, "all_rate_limited", "You can use @all once per hour here");
          }
          const dayCount = await client.query<{ n: string }>(
            `SELECT count(*)::text AS n FROM chat.messages
             WHERE author_id=$1 AND mentions_all=true AND asset_id IN (
               SELECT id FROM assets.assets WHERE community_id=$2
             ) AND created_at > now() - interval '1 day'`,
            [request.user?.id, row.community_id],
          );
          if (Number(dayCount.rows[0]?.n ?? 0) >= 3) {
            throw new ApiException(429, "all_rate_limited", "You can use @all up to 3 times a day here");
          }
        }
      }
      await client.query(
        `INSERT INTO chat.messages (
          id,asset_id,author_id,body,content,reply_to_id,seq,client_msg_id,mentions_all,created_at
        ) VALUES ($1,$2,$3,$4,$4,$5,$6,$7,$8,now())`,
        [id, assetId, request.user?.id, text, input.replyToId ?? null, seq, clientMsgId, notifyAll],
      );
      if (notifyAll) {
        await insertOutboxEvent(client, {
          id: randomUUID(),
          type: "mention.all",
          version: 1,
          timestamp: new Date().toISOString(),
          actor: String(request.user?.id ?? ""),
          data: { messageId: id, assetId, communityId: row.community_id, kind: "message" },
        });
      }
      for (const name of names) {
        const mentioned = await client.query<{ id: string }>(
          `SELECT profile.id FROM users.profiles profile
           JOIN communities.memberships membership ON membership.user_id=profile.id
           JOIN assets.assets asset ON asset.community_id=membership.community_id
           WHERE asset.id=$2 AND lower(profile.username)=lower($1)
             AND profile.deleted_at IS NULL AND profile.id<>$3`,
          [name, assetId, request.user?.id],
        );
        if (mentioned.rows[0]) {
          await client.query(
            "INSERT INTO chat.mentions (id,message_id,user_id,asset_id) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING",
            [randomUUID(), id, mentioned.rows[0].id, assetId],
          );
          await this.redis.client.hincrby(`ment:${mentioned.rows[0].id}`, assetId, 1);
        }
      }
      const result = await client.query<Record<string, unknown>>(
        `SELECT m.*,p.username AS author_username,p.avatar_id AS author_avatar
         FROM chat.messages m JOIN users.profiles p ON p.id=m.author_id WHERE m.id=$1`,
        [id],
      );
      return result.rows[0];
    });
    if (pending.result && pending.result.findings.length > 0) {
      await this.clusterGovernance?.finalize(pending.result.findings, {
        communityId,
        userId: String(request.user?.id ?? ""),
        role: null,
        assetId,
        messageId: String(message.id ?? ""),
        messageKind: "chat",
        text,
      });
    }
    const authorId = String(message.author_id);
    const ranks = await this.publicRanks.load([authorId]);
    const chatAvatar = avatarReferenceForId((message as { author_avatar?: unknown }).author_avatar);
    const chatItem: Record<string, unknown> = { ...message, rank: ranks.get(authorId) ?? "nobis" };
    delete chatItem.author_avatar;
    if (chatAvatar) chatItem.authorAvatar = chatAvatar;
    const totalMs = performance.now() - timingStart;
    if (process.env.SQUARE_TIMING_LOG === "true" || process.env.TIMING_LOG === "true") {
      this.logger.log(JSON.stringify({ event: "message.send", scope: "asset", totalMs, messageId: String(message.id ?? ""), assetId }));
    }
    if (reply) reply.header("Server-Timing", `total;dur=${totalMs.toFixed(1)}`);
    this.logger.log(`message.created source=client kind=chat messageId=${String(message.id ?? "")} assetId=${assetId} authorId=${authorId} mentionsAll=${Boolean((message as { mentions_all?: unknown }).mentions_all)}`);
    return chatItem;
  }

  @Patch("messages/:id")
  async editChat(@Param("id") id: string, @Req() request: ConversationRequest, @Body() body: unknown) {
    const input = z.object({ body: z.string().trim().min(1).max(2000) }).strict().parse(body);
    const scope = await this.database.pool.query<{ community_id: string }>(
      `SELECT asset.community_id FROM chat.messages message
       JOIN assets.assets asset ON asset.id=message.asset_id
       WHERE message.id=$1 AND message.author_id=$2 AND message.deleted_at IS NULL`,
      [id, request.user?.id],
    );
    if (!scope.rows[0]) throw new ApiException(404, "not_found", "Message not found");
    await this.clusterModeration?.assertCanInteract(scope.rows[0].community_id, String(request.user?.id ?? ""));
    const result = await this.database.pool.query(
      `UPDATE chat.messages message SET body=$1,content=$1,edited_at=now()
       FROM assets.assets asset
       JOIN communities.memberships membership ON membership.community_id=asset.community_id
       WHERE message.id=$2 AND message.author_id=$3 AND message.asset_id=asset.id
         AND membership.user_id=$3 AND message.deleted_at IS NULL AND asset.deleted_at IS NULL
       RETURNING message.id`,
      [input.body, id, request.user?.id],
    );
    if (!result.rowCount) throw new ApiException(404, "not_found", "Message not found");
    return { ok: true };
  }

  @Delete("messages/:id")
  async deleteChat(@Param("id") id: string, @Req() request: ConversationRequest) {
    const result = await this.database.pool.query(
      `UPDATE chat.messages message SET deleted_at=now(),body=''
       FROM assets.assets asset
       JOIN communities.memberships membership ON membership.community_id=asset.community_id
       WHERE message.id=$1 AND message.author_id=$2 AND message.asset_id=asset.id
         AND membership.user_id=$2 AND message.deleted_at IS NULL AND asset.deleted_at IS NULL
       RETURNING message.id`,
      [id, request.user?.id],
    );
    if (!result.rowCount) throw new ApiException(404, "not_found", "Message not found");
    return { ok: true };
  }

  @Post("assets/:id/typing")
  async typing(@Param("id") assetId: string, @Req() request: ConversationRequest) {
    const access = await this.database.pool.query<{ community_id: string; role: string | null }>(
      `SELECT community.id AS community_id,membership.role
       FROM assets.assets asset
       JOIN communities.communities community ON community.id=asset.community_id
       JOIN communities.memberships membership ON membership.community_id=community.id
       WHERE asset.id=$1 AND membership.user_id=$2 AND asset.deleted_at IS NULL AND community.deleted_at IS NULL
         AND membership.role=ANY(asset.can_read_roles)`,
      [assetId, request.user?.id],
    );
    if (!access.rows[0]) throw new ApiException(404, "not_found", "Asset not found");
    await this.clusterModeration?.assertCanInteract(access.rows[0].community_id, String(request.user?.id ?? ""));
    return { ok: true };
  }

  @Post("assets/:id/read")
  async markAssetRead(@Param("id") assetId: string, @Req() request: ConversationRequest, @Body() body: unknown) {
    const input = readCursorSchema.parse(body);
    const access = await this.database.pool.query<{ latest_seq: number | string }>(
      `SELECT COALESCE((SELECT MAX(message.seq) FROM chat.messages message WHERE message.asset_id=asset.id),0) AS latest_seq
       FROM assets.assets asset
       JOIN communities.communities community ON community.id=asset.community_id
       JOIN communities.memberships membership ON membership.community_id=asset.community_id
       WHERE asset.id=$1 AND membership.user_id=$2 AND asset.deleted_at IS NULL
         AND community.deleted_at IS NULL
         AND membership.role=ANY(asset.can_read_roles)
         AND (NOT asset.hidden_from_members OR membership.role IN ('owner','admin'))`,
      [assetId, request.user?.id],
    );
    const row = access.rows[0];
    if (!row) throw new ApiException(404, "not_found", "Asset not found");
    const seq = Math.min(input.seq ?? Number(row.latest_seq), Number(row.latest_seq));
    await this.database.pool.query(
      `INSERT INTO chat.read_cursors (asset_id,user_id,seq)
       VALUES ($1,$2,$3)
       ON CONFLICT (asset_id,user_id) DO UPDATE SET seq=GREATEST(chat.read_cursors.seq,$3),updated_at=now()`,
      [assetId, request.user?.id, seq],
    );
    return { ok: true };
  }

  @Get("assets/:id/mentions")
  async chatMentions(@Param("id") assetId: string, @Req() request: ConversationRequest) {
    const result = await this.database.pool.query<{ message_id: string; seq: number; created_at: Date }>(
      `SELECT mention.message_id,message.seq,mention.created_at
       FROM chat.mentions mention
       JOIN chat.messages message ON message.id=mention.message_id
       JOIN assets.assets asset ON asset.id=mention.asset_id
       JOIN communities.memberships membership ON membership.community_id=asset.community_id
         WHERE mention.asset_id=$1 AND mention.user_id=$2 AND membership.user_id=$2
           AND membership.role=ANY(asset.can_read_roles)
           AND (NOT asset.hidden_from_members OR membership.role IN ('owner','admin'))
           AND asset.deleted_at IS NULL
         AND mention.seen_at IS NULL
       ORDER BY message.seq`,
      [assetId, request.user?.id],
    );
    return result.rows.map(row => mentionRecordSchema.parse({
      messageId: row.message_id,
      seq: Number(row.seq),
      createdAt: row.created_at.toISOString(),
    }));
  }

  @Post("assets/:id/mentions/seen")
  async seenChatMentions(@Param("id") assetId: string, @Req() request: ConversationRequest, @Body() body: unknown) {
    const input = mentionSeenRequestSchema.parse(body);
    if ("all" in input) {
      await this.database.pool.query(
        `UPDATE chat.mentions mention SET seen_at=now()
         WHERE mention.asset_id=$1 AND mention.user_id=$2 AND mention.seen_at IS NULL
           AND EXISTS (
             SELECT 1 FROM assets.assets asset
             JOIN communities.memberships membership ON membership.community_id=asset.community_id
             WHERE asset.id=mention.asset_id AND membership.user_id=$2
           )`,
        [assetId, request.user?.id],
      );
    } else {
      await this.database.pool.query(
        `UPDATE chat.mentions mention SET seen_at=now()
         WHERE mention.asset_id=$1 AND mention.user_id=$2 AND mention.message_id=ANY($3::text[])
           AND EXISTS (
             SELECT 1 FROM assets.assets asset
             JOIN communities.memberships membership ON membership.community_id=asset.community_id
             WHERE asset.id=mention.asset_id AND membership.user_id=$2
           )`,
        [assetId, request.user?.id, input.messageIds],
      );
    }
    return apiOkResponseSchema.parse({ ok: true });
  }

  @Get("assets/:id/mentionable")
  async assetMentionable(@Param("id") assetId: string, @Req() request: ConversationRequest, @Query("q") q?: string, @Query("cursor") cursor?: string, @Query("limit") limitValue?: string) {
    await this.consumeWriteLimit(String(request.user?.id ?? ""), "mentionable-read", 60);
    const query = mentionableQuerySchema.parse({ q, cursor, limit: limitValue });
    const limit = query.limit ?? 50;
    const search = (query.q || "").trim().toLowerCase();
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT DISTINCT profile.id,profile.username,profile.avatar_id,profile.school_name,membership.role
       FROM assets.assets asset
       JOIN communities.memberships viewer ON viewer.community_id=asset.community_id AND viewer.user_id=$2
       JOIN communities.memberships membership ON membership.community_id=asset.community_id
       JOIN users.profiles profile ON profile.id=membership.user_id
       WHERE asset.id=$1 AND asset.deleted_at IS NULL
         AND viewer.role=ANY(asset.can_read_roles)
         AND (NOT asset.hidden_from_members OR viewer.role IN ('owner','admin'))
         AND profile.deleted_at IS NULL
         AND profile.id<>$2
         AND ($3='' OR lower(profile.username) LIKE $4)
         AND NOT EXISTS (
           SELECT 1 FROM users.blocks block
           WHERE (block.blocker_id=$2 AND block.blocked_id=profile.id)
              OR (block.blocker_id=profile.id AND block.blocked_id=$2)
         )
       ORDER BY profile.username LIMIT $5`,
      [assetId, request.user?.id, search, `${search}%`, limit],
    );
    const ranks = await this.publicRanks.load(result.rows.map(row => String(row.id)));
    return mentionableMembersPageSchema.parse({
      items: result.rows.map(row => ({
        id: row.id,
        username: row.username,
        rank: ranks.get(String(row.id)) ?? "nobis",
        ...(row.avatar_id ? { avatar: avatarReferenceForId(row.avatar_id) } : {}),
        ...(row.school_name ? { schoolName: String(row.school_name) } : {}),
        role: row.role,
      })),
      nextCursor: null,
    });
  }

  @Get("dm/conversations/:id/mentionable")
  async dmMentionable(@Param("id") id: string, @Req() request: ConversationRequest, @Query("q") q?: string, @Query("cursor") cursor?: string, @Query("limit") limitValue?: string) {
    await this.consumeWriteLimit(String(request.user?.id ?? ""), "mentionable-read", 60);
    const query = mentionableQuerySchema.parse({ q, cursor, limit: limitValue });
    const limit = query.limit ?? 50;
    const search = (query.q || "").trim().toLowerCase();
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT profile.id,profile.username,profile.avatar_id,profile.school_name
       FROM dm.participants mine
       JOIN dm.participants peer ON peer.conversation_id=mine.conversation_id
       JOIN users.profiles profile ON profile.id=peer.user_id
       WHERE mine.conversation_id=$1 AND mine.user_id=$2
         AND peer.user_id<>$2
         AND profile.deleted_at IS NULL
         AND ($3='' OR lower(profile.username) LIKE $4)
         AND NOT EXISTS (
           SELECT 1 FROM users.blocks block
           WHERE (block.blocker_id=$2 AND block.blocked_id=profile.id)
              OR (block.blocker_id=profile.id AND block.blocked_id=$2)
         )
       LIMIT $5`,
      [id, request.user?.id, search, `${search}%`, limit],
    );
    const ranks = await this.publicRanks.load(result.rows.map(row => String(row.id)));
    return mentionableMembersPageSchema.parse({
      items: result.rows.map(row => ({
        id: row.id,
        username: row.username,
        rank: ranks.get(String(row.id)) ?? "nobis",
        ...(row.avatar_id ? { avatar: avatarReferenceForId(row.avatar_id) } : {}),
        ...(row.school_name ? { schoolName: String(row.school_name) } : {}),
      })),
      nextCursor: null,
    });
  }

  @Get("dm/conversations")
  async dmList(@Req() request: ConversationRequest, @Query("limit") limitValue?: string) {
    this.assertDirectMessagesEnabled();
    const limit = Math.min(100, Math.max(1, Number(limitValue || 30)));
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT c.id,p.username,p.id AS participant_id,p.avatar_id,
              (SELECT body FROM dm.messages m WHERE m.conversation_id=c.id AND m.deleted_at IS NULL ORDER BY seq DESC LIMIT 1) AS last_message,
              (SELECT created_at FROM dm.messages m WHERE m.conversation_id=c.id AND m.deleted_at IS NULL ORDER BY seq DESC LIMIT 1) AS last_message_at,
              (SELECT count(*)::int FROM dm.messages unread
               WHERE unread.conversation_id=c.id AND unread.author_id<>$1 AND unread.deleted_at IS NULL
                 AND unread.seq>COALESCE(
                   (SELECT cursor.seq FROM dm.read_cursors cursor
                    WHERE cursor.conversation_id=c.id AND cursor.user_id=$1),
                   0
                 )) AS unread_count
       FROM dm.conversations c
       JOIN dm.participants mine ON mine.conversation_id=c.id AND mine.user_id=$1
       JOIN dm.participants peer ON peer.conversation_id=c.id AND peer.user_id<>$1
       JOIN users.profiles p ON p.id=peer.user_id
       WHERE c.hidden_at IS NULL AND c.last_message_id IS NOT NULL
       ORDER BY c.created_at DESC LIMIT $2`,
      [request.user?.id, limit],
    );
    const ranks = await this.publicRanks.load(result.rows.map(row => String(row.participant_id)));
    const presence = await this.presence?.effectiveFor(
      request.user?.id,
      result.rows.map(row => String(row.participant_id)),
    );
    const items = result.rows.map(row => {
      const lastMessageAt = row.last_message_at instanceof Date
        ? row.last_message_at.toISOString()
        : typeof row.last_message_at === "string"
          ? row.last_message_at
          : undefined;
      return {
        id: String(row.id),
        participant: {
        id: String(row.participant_id),
        username: String(row.username),
        rank: ranks.get(String(row.participant_id)) ?? "nobis",
        ...(row.avatar_id ? { avatar: avatarReferenceForId(row.avatar_id) } : {}),
        },
        ...(typeof row.last_message === "string" ? { lastMessage: row.last_message } : {}),
        ...(lastMessageAt ? { lastMessageAt } : {}),
        unreadCount: Number(row.unread_count ?? 0),
        ...(presence?.[String(row.participant_id)]
          ? { presence: presence[String(row.participant_id)] }
          : {}),
      };
    });
    return dmConversationsResponseSchema.parse({ items, page: { next: null, prev: null } });
  }

  @Post("dm/conversations")
  async createDm(@Req() request: ConversationRequest, @Body() body: unknown) {
    this.assertDirectMessagesEnabled();
    const { username } = dmStartRequestSchema.parse(body);
    const senderId = request.user?.id;
    if (!senderId) throw new ApiException(401, "unauthenticated", "Sign in to continue");
    await this.consumeWriteLimit(senderId, "dm-create", 20);
    const peer = await this.database.pool.query<{ id: string }>(
      "SELECT id FROM users.profiles WHERE lower(username)=lower($1) AND deleted_at IS NULL",
      [username.replace(/^#/, "")],
    );
    if (!peer.rows[0]) throw new ApiException(404, "not_found", "User not found");
    if (peer.rows[0].id === senderId) throw new ApiException(422, "cannot_message_self", "You cannot message yourself");
    await this.assertDmAllowed(senderId, peer.rows[0].id);
    const pair = [senderId, peer.rows[0].id].sort().join(":");
    const conversation = await this.database.transaction(async (client) => {
      const found = await client.query<{ id: string }>(
        `INSERT INTO dm.conversations (id,pair_key) VALUES ($1,$2)
         ON CONFLICT (pair_key) DO UPDATE SET pair_key=EXCLUDED.pair_key,hidden_at=NULL
         RETURNING id`,
        [randomUUID(), pair],
      );
      const id = found.rows[0].id;
      await client.query(
        "INSERT INTO dm.participants (conversation_id,user_id) VALUES ($1,$2),($1,$3) ON CONFLICT DO NOTHING",
        [id, senderId, peer.rows[0].id],
      );
      return id;
    });
    return dmStartResponseSchema.parse({ conversationId: conversation });
  }

  @Get("dm/conversations/:id/messages")
  async dmMessages(
    @Param("id") id: string,
    @Req() request: ConversationRequest,
    @Query("before") before?: string,
    @Query("after") after?: string,
    @Query("limit") limitValue?: string,
  ) {
    this.assertDirectMessagesEnabled();
    const normalizedLimit = limitValue !== undefined && /^\d+$/.test(limitValue)
      ? Math.min(Number(limitValue), DM_MAX_PAGE + 1)
      : limitValue;
    const query = dmMessageQuerySchema.parse({ before, after, limit: normalizedLimit });
    const userId = String(request.user?.id ?? "");
    const readLimit = await this.rateLimiter?.consume("dm-messages-read", userId, {
      limit: 120,
      windowMs: 60_000,
    });
    if (readLimit && !readLimit.allowed) {
      throw new ApiException(429, "rate_limited", "Too many requests", null, Math.ceil(readLimit.retryAfterMs / 1000));
    }
    const participant = await this.database.pool.query(
      "SELECT 1 FROM dm.participants WHERE conversation_id=$1 AND user_id=$2",
      [id, userId],
    );
    if (!participant.rowCount) throw new ApiException(404, "not_found", "Conversation not found");
    const defaultLimit = query.before ? this.config.DM_OLDER_PAGE : this.config.DM_FIRST_PAGE;
    const limit = Math.min(query.limit ?? defaultLimit, this.config.DM_MAX_PAGE, DM_MAX_PAGE);
    const cursorId = query.before ?? query.after;
    let cursorSeq: string | null = null;
    if (cursorId) {
      const cursor = await this.database.pool.query<{ id: string; seq: string }>(
        "SELECT id,seq::text AS seq FROM dm.messages WHERE conversation_id=$1 AND id=$2",
        [id, cursorId],
      );
      if (!cursor.rows[0]) throw new ApiException(400, "invalid_cursor", "Invalid message cursor");
      cursorSeq = cursor.rows[0].seq;
    }
    const isAfter = Boolean(query.after);
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT m.*,p.username AS author_username,p.avatar_id AS author_avatar,
              reply.id AS reply_id, reply.body AS reply_body, reply.deleted_at AS reply_deleted_at,
              reply_user.username AS reply_author_username, reply_user.avatar_id AS reply_author_avatar_id
       FROM dm.messages m JOIN users.profiles p ON p.id=m.author_id
       LEFT JOIN dm.messages reply ON reply.id=m.reply_to_id
       LEFT JOIN users.profiles reply_user ON reply_user.id=reply.author_id
       WHERE m.conversation_id=$1 AND m.deleted_at IS NULL
        AND ($2::bigint IS NULL OR (m.seq,m.id) ${isAfter ? ">" : "<"} ($2::bigint,$3::text))
       ORDER BY m.seq ${isAfter ? "ASC" : "DESC"},m.id ${isAfter ? "ASC" : "DESC"} LIMIT $4`,
      [id, cursorSeq, cursorId ?? null, limit + 1],
    );
    const hasMore = result.rows.length > limit;
    const pageRows = result.rows.slice(0, limit);
    if (!isAfter) pageRows.reverse();
    const ranks = await this.publicRanks.load(pageRows.map(row => String(row.author_id)));
    const items = pageRows.map((row) => {
      const senderId = String(row.sender_id ?? row.author_id);
      const username = String(row.author_username);
      const rank = ranks.get(String(row.author_id)) ?? "nobis";
      const avatar = row.author_avatar
        ? avatarReferenceForId(String(row.author_avatar))
        : undefined;
      const replyToId = row.reply_to_id ? String(row.reply_to_id) : undefined;
      const replyDeleted = Boolean(row.reply_deleted_at);
      const replyPreview = replyToId
        ? {
            id: replyToId,
            authorUsername: (row.reply_author_username as string | null) ?? "unknown",
            rank: "nobis",
            ...(row.reply_author_avatar_id ? { authorAvatar: avatarReferenceForId(String(row.reply_author_avatar_id)) } : {}),
            snippet: replyDeleted ? "" : String(row.reply_body ?? "").trim().slice(0, 80),
            deleted: replyDeleted,
          }
        : undefined;
      return {
        id: String(row.id),
        conversationId: String(row.conversation_id),
        senderId,
        authorUsername: username,
        rank,
        ...(avatar ? { authorAvatar: avatar } : {}),
        ...(row.client_msg_id ? { clientMsgId: String(row.client_msg_id) } : {}),
        sender: { id: senderId, username, rank, ...(avatar ? { avatar } : {}) },
        text: String(row.body ?? row.content ?? ""),
        createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
        status: "sent" as const,
        ...(replyToId ? { replyToId } : {}),
        ...(replyPreview ? { replyPreview } : {}),
        reactions: [],
      };
    });
    return dmMessagesPageSchema.parse({
      items,
      hasMore,
      nextCursor: hasMore ? (isAfter ? items[items.length - 1]?.id : items[0]?.id) ?? null : null,
    });
  }

  @Post("dm/conversations/:id/messages")
  async sendDm(@Param("id") id: string, @Req() request: ConversationRequest, @Body() body: unknown, @Res({ passthrough: true }) reply?: FastifyReply) {
    const timingStart = performance.now();
    this.assertDirectMessagesEnabled();
    const input = parseSendMessage(body);
    const text = input.body ?? input.text ?? "";
    if (!text.trim()) throw new ApiException(400, "validation_failed", "Message is required", "body");
    // DMs have no tagging (task C): @name is plain text, no mention rows.
    const userId = String(request.user?.id ?? "");
    const userLimit = await this.rateLimiter?.consume("dm-send-user", userId, {
      limit: 30,
      windowMs: 60_000,
    });
    if (userLimit && !userLimit.allowed) {
      throw new ApiException(429, "dm_rate_limited", "Too many messages. Try again later.", null, Math.ceil(userLimit.retryAfterMs / 1000));
    }
    const participant = await this.database.pool.query<{ peer_id: string }>(
      `SELECT peer.user_id AS peer_id
       FROM dm.participants mine
       JOIN dm.participants peer ON peer.conversation_id=mine.conversation_id AND peer.user_id<>mine.user_id
       WHERE mine.conversation_id=$1 AND mine.user_id=$2`,
      [id, request.user?.id],
    );
    if (!participant.rows[0]) throw new ApiException(404, "not_found", "Conversation not found");
    const conversationLimit = await this.rateLimiter?.consume(
      "dm-send-conversation",
      `${userId}:${id}`,
      { limit: 30, windowMs: 60_000 },
    );
    if (conversationLimit && !conversationLimit.allowed) {
      throw new ApiException(429, "dm_rate_limited", "Too many messages. Try again later.", null, Math.ceil(conversationLimit.retryAfterMs / 1000));
    }
    await this.assertDmAllowed(userId, participant.rows[0].peer_id);
    const clientMsgId = input.clientMsgId ?? randomUUID();
    const message = await this.database.transaction(async (client) => {
      const existing = await client.query<Record<string, unknown>>(
        "SELECT * FROM dm.messages WHERE conversation_id=$1 AND client_msg_id=$2",
        [id, clientMsgId],
      );
      if (existing.rows[0]?.author_id && existing.rows[0].author_id !== userId) {
        throw new ApiException(409, "conflict", "Message id was already used");
      }
      if (!existing.rows[0]) {
        if (input.replyToId) {
          const reply = await client.query(
            "SELECT 1 FROM dm.messages WHERE id=$1 AND conversation_id=$2 AND deleted_at IS NULL",
            [input.replyToId, id],
          );
          if (!reply.rowCount) throw new ApiException(404, "not_found", "Reply target not found");
        }
        const seq = Number(await this.redis.client.hincrby(`dmseq:${id}`, "seq", 1));
        const messageId = randomUUID();
        const inserted = await client.query<{ id: string }>(
          `INSERT INTO dm.messages
             (id,conversation_id,author_id,body,sender_id,content,reply_to_id,seq,client_msg_id,created_at)
           VALUES ($1,$2,$3,$4,$3,$4,$5,$6,$7,now())
           ON CONFLICT (conversation_id,client_msg_id) DO NOTHING
           RETURNING id`,
          [messageId, id, userId, text, input.replyToId ?? null, seq, clientMsgId],
        );
        if (!inserted.rowCount) {
          const duplicate = await client.query<{ author_id: string }>(
            "SELECT author_id FROM dm.messages WHERE conversation_id=$1 AND client_msg_id=$2",
            [id, clientMsgId],
          );
          if (duplicate.rows[0]?.author_id !== userId) {
            throw new ApiException(409, "conflict", "Message id was already used");
          }
        }
      }
      const canonical = await client.query<Record<string, unknown>>(
        `SELECT m.id,m.conversation_id,m.author_id,m.sender_id,m.body,m.content,
                m.client_msg_id,m.reply_to_id,m.created_at,p.username,p.avatar_id,
                reply.id AS reply_id, reply.body AS reply_body, reply.deleted_at AS reply_deleted_at,
                reply_user.username AS reply_author_username, reply_user.avatar_id AS reply_author_avatar_id
         FROM dm.messages m
         JOIN users.profiles p ON p.id=m.author_id
         LEFT JOIN dm.messages reply ON reply.id=m.reply_to_id
         LEFT JOIN users.profiles reply_user ON reply_user.id=reply.author_id
         WHERE m.conversation_id=$1 AND m.client_msg_id=$2`,
        [id, clientMsgId],
      );
      const row = canonical.rows[0];
      if (!row?.id || row.author_id !== userId) {
        throw new ApiException(500, "dm_message_persist_failed", "Message could not be saved");
      }
      await client.query(
        `UPDATE dm.conversations conversation
         SET last_message_id=(
           SELECT message.id
           FROM dm.messages message
           WHERE message.conversation_id=conversation.id
           ORDER BY message.seq DESC,message.id DESC
           LIMIT 1
         ),hidden_at=NULL
         WHERE conversation.id=$1`,
        [id],
      );
      return row;
    });
    const ranks = await this.publicRanks.load([userId]);
    const rank = ranks.get(userId) ?? "nobis";
    const avatar = message.avatar_id
      ? avatarReferenceForId(String(message.avatar_id))
      : undefined;
    const replyToId = message.reply_to_id ? String(message.reply_to_id) : undefined;
    const replyDeleted = Boolean(message.reply_deleted_at);
    const replyPreview = replyToId
      ? {
          id: replyToId,
          authorUsername: (message.reply_author_username as string | null) ?? "unknown",
          rank: "nobis",
          ...(message.reply_author_avatar_id ? { authorAvatar: avatarReferenceForId(String(message.reply_author_avatar_id)) } : {}),
          snippet: replyDeleted ? "" : String(message.reply_body ?? "").trim().slice(0, 80),
          deleted: replyDeleted,
        }
      : undefined;
    const totalMs = performance.now() - timingStart;
    if (process.env.SQUARE_TIMING_LOG === "true" || process.env.TIMING_LOG === "true") {
      this.logger.log(JSON.stringify({ event: "message.send", scope: "dm", totalMs, messageId: String(message.id) }));
    }
    if (reply) reply.header("Server-Timing", `total;dur=${totalMs.toFixed(1)}`);
    return dmMessageSchema.parse({
      id: String(message.id),
      conversationId: String(message.conversation_id),
      senderId: userId,
      authorUsername: String(message.username),
      rank,
      ...(avatar ? { authorAvatar: avatar } : {}),
      clientMsgId: String(message.client_msg_id),
      sender: {
        id: userId,
        username: String(message.username),
        rank,
        ...(avatar ? { avatar } : {}),
      },
      text: String(message.body ?? message.content ?? ""),
      createdAt: message.created_at instanceof Date
        ? message.created_at.toISOString()
        : String(message.created_at),
      status: "sent",
      ...(replyToId ? { replyToId } : {}),
      ...(replyPreview ? { replyPreview } : {}),
      reactions: [],
    });
  }

  @Get("dm/conversations/:id")
  async getDm(@Param("id") id: string, @Req() request: ConversationRequest) {
    this.assertDirectMessagesEnabled();
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT c.id,c.created_at,p.username,p.id AS participant_id,p.avatar_id
       FROM dm.conversations c
       JOIN dm.participants mine ON mine.conversation_id=c.id AND mine.user_id=$1
       JOIN dm.participants peer ON peer.conversation_id=c.id AND peer.user_id<>$1
       JOIN users.profiles p ON p.id=peer.user_id
       WHERE c.id=$2 AND c.hidden_at IS NULL`,
      [request.user?.id, id],
    );
    const row = result.rows[0];
    if (!row) throw new ApiException(404, "not_found", "Conversation not found");
    const ranks = await this.publicRanks.load([String(row.participant_id)]);
    const effectivePresence = await this.presence?.effectiveFor(
      request.user?.id,
      [String(row.participant_id)],
    );
    return {
      id: row.id,
      ...(effectivePresence?.[String(row.participant_id)]
        ? { presence: effectivePresence[String(row.participant_id)] }
        : {}),
      participant: {
        id: String(row.participant_id),
        username: String(row.username),
        rank: ranks.get(String(row.participant_id)) ?? "nobis",
        ...(row.avatar_id ? { avatar: avatarReferenceForId(row.avatar_id) } : {}),
      },
    };
  }

  @Delete("dm/conversations/:conversationId/messages/:messageId")
  async deleteDm(@Param("conversationId") conversationId: string, @Param("messageId") messageId: string, @Req() request: ConversationRequest) {
    await this.consumeWriteLimit(String(request.user?.id ?? ""), "dm-delete", 30);
    const result = await this.database.pool.query(
      `UPDATE dm.messages message SET deleted_at=now(),body='',sender_id=sender_id
       FROM dm.participants participant
       WHERE message.id=$1 AND message.conversation_id=$2 AND participant.conversation_id=$2
         AND participant.user_id=$3 AND message.author_id=$3 AND message.deleted_at IS NULL
       RETURNING message.id`,
      [messageId, conversationId, request.user?.id],
    );
    if (!result.rowCount) throw new ApiException(404, "not_found", "Message not found");
    return { ok: true };
  }

  @Patch("dm/conversations/:id")
  async muteDm(@Param("id") id: string, @Req() request: ConversationRequest, @Body() body: unknown) {
    const input = z.object({ muted: z.boolean() }).strict().parse(body);
    const result = await this.database.pool.query(
      `UPDATE dm.participants SET muted_until=CASE WHEN $2 THEN now()+interval '100 years' ELSE NULL END
       WHERE conversation_id=$1 AND user_id=$3 RETURNING conversation_id`,
      [id, input.muted, request.user?.id],
    );
    if (!result.rowCount) throw new ApiException(404, "not_found", "Conversation not found");
    return { id, muted: input.muted };
  }

  @Delete("dm/conversations/:id")
  async hideDm(@Param("id") id: string, @Req() request: ConversationRequest) {
    const access = await this.database.pool.query(
      "SELECT 1 FROM dm.participants WHERE conversation_id=$1 AND user_id=$2",
      [id, request.user?.id],
    );
    if (!access.rowCount) throw new ApiException(404, "not_found", "Conversation not found");
    await this.database.pool.query(
      "UPDATE dm.conversations SET hidden_at=now() WHERE id=$1",
      [id],
    );
    return { ok: true };
  }

  @Post("dm/conversations/:id/read")
  async readDm(@Param("id") id: string, @Req() request: ConversationRequest, @Body() body: unknown) {
    this.assertDirectMessagesEnabled();
    const input = readCursorSchema.parse(body);
    const access = await this.database.pool.query<{ latest_seq: number | string }>(
      `SELECT COALESCE((SELECT MAX(message.seq) FROM dm.messages message WHERE message.conversation_id=conversation.id),0) AS latest_seq
       FROM dm.conversations conversation
       JOIN dm.participants participant ON participant.conversation_id=conversation.id
       WHERE conversation.id=$1 AND participant.user_id=$2`,
      [id, request.user?.id],
    );
    const row = access.rows[0];
    if (!row) throw new ApiException(404, "not_found", "Conversation not found");
    const seq = Math.min(input.seq ?? Number(row.latest_seq), Number(row.latest_seq));
    await this.database.pool.query(
      `INSERT INTO dm.read_cursors (conversation_id,user_id,seq) VALUES ($1,$2,$3)
       ON CONFLICT (conversation_id,user_id) DO UPDATE SET seq=GREATEST(dm.read_cursors.seq,$3)`,
      [id, request.user?.id, seq],
    );
    return { ok: true };
  }
}
