import { createHmac, randomBytes } from "node:crypto";
import { Body, Controller, Delete, Get, Inject, Optional, Param, Patch, Post, Put, Query, Req, Res } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { FastifyReply } from "fastify";
import type { AuthenticatedUser, BackendConfig } from "@square/kernel";
import { ApiException, DatabaseService, RedisRateLimiter, RedisService } from "@square/kernel";
import { z } from "zod";
import {
  apiOkResponseSchema,
  feedbackRequestSchema,
  mentionRecordSchema,
  mentionSeenRequestSchema,
  presenceHeartbeatRequestSchema,
  uploadSignRequestSchema,
  uploadSignResponseSchema,
} from "@square/shared";
import { PublicRankCacheService } from "./public-rank-cache.service";
import { BACKEND_CONFIG } from "./tokens";
import { avatarReferenceForId } from "./avatar-media";
import { PresenceService } from "./presence.service";

type UtilityRequest = FastifyRequest & { user?: AuthenticatedUser };

const notificationSchema = z.object({
  value: z.enum(["all", "mentions", "muted"]),
}).strict();
const presenceSchema = z.object({
  mode: z.enum(["online", "offline"]),
}).strict();
@Controller()
export class UtilityController {
  constructor(
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
    private readonly limiter: RedisRateLimiter,
    @Inject(BACKEND_CONFIG) private readonly config: BackendConfig,
    private readonly ranks: PublicRankCacheService,
    @Optional() private readonly presenceService?: PresenceService,
  ) {}

  private async limit(userId: string, family: string, limit: number, windowMs = 60_000) {
    const result = await this.limiter.consume(family, userId, { limit, windowMs });
    if (!result.allowed) {
      throw new ApiException(429, "rate_limited", "Too many requests. Try again later.", null, Math.ceil(result.retryAfterMs / 1000));
    }
  }

  @Post("feedback")
  async feedback(@Req() request: UtilityRequest, @Body() body: unknown) {
    const input = feedbackRequestSchema.parse(body);
    await this.limit(request.user!.id, "feedback", 5, 60 * 60_000);
    await this.database.pool.query(
      "INSERT INTO users.feedback (id,user_id,category,message,screenshot_url) VALUES ($1,$2,$3,$4,$5)",
      [randomBytes(16).toString("hex"), request.user!.id, input.category, input.message, input.screenshotUrl ?? null],
    );
    return apiOkResponseSchema.parse({ ok: true });
  }

  @Patch("me/communities/:communityId/notification")
  async communityNotification(@Req() request: UtilityRequest, @Param("communityId") communityId: string, @Body() body: unknown) {
    const input = notificationSchema.parse(body);
    await this.limit(request.user!.id, "community-notification", 30);
    await this.database.pool.query(
      `INSERT INTO notifications.community_preferences (community_id,user_id,value,updated_at)
       VALUES ($1,$2,$3,now())
       ON CONFLICT (community_id,user_id) DO UPDATE SET value=EXCLUDED.value,updated_at=now()`,
      [communityId, request.user!.id, input.value],
    );
    return apiOkResponseSchema.parse({ ok: true });
  }

  @Post("uploads/sign")
  async signUpload(@Req() request: UtilityRequest, @Body() body: unknown) {
    const input = uploadSignRequestSchema.parse(body);
    await this.limit(request.user!.id, "upload-sign", 10);
    if (!this.config.UPLOADS_ENABLED) throw new ApiException(403, "uploads_disabled", "Uploads are unavailable");
    if (!this.config.CLOUDINARY_CLOUD_NAME || !this.config.CLOUDINARY_API_KEY || !this.config.CLOUDINARY_API_SECRET) {
      throw new ApiException(503, "service_unavailable", "Upload signing is not configured");
    }
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = `${this.config.CLOUDINARY_UPLOAD_FOLDER}/${input.kind}`;
    const signature = createHmac("sha256", this.config.CLOUDINARY_API_SECRET)
      .update(`folder=${folder}&timestamp=${timestamp}`)
      .digest("hex");
    return uploadSignResponseSchema.parse({
      signature,
      timestamp,
      cloudName: this.config.CLOUDINARY_CLOUD_NAME,
      apiKey: this.config.CLOUDINARY_API_KEY,
      folder,
    });
  }

  @Get("presence")
  async presence(@Req() request: UtilityRequest, @Query("ids") idsValue?: string) {
    await this.limit(request.user!.id, "presence-read", 120);
    const ids = [...new Set((idsValue || "").split(",").map((id) => id.trim()).filter(Boolean))].slice(0, 100);
    if (!ids.length) return {};
    const result = await this.database.pool.query<{ id: string }>(
      `SELECT id FROM users.profiles
       WHERE (id=ANY($1::text[]) OR lower(username)=ANY($2::text[])) AND deleted_at IS NULL
      `,
      [ids, ids.map((id) => id.toLowerCase())],
    );
    const effective = await this.presenceService?.effectiveFor(request.user?.id, result.rows.map((row) => row.id));
    return Object.fromEntries(
      result.rows.flatMap((row) => effective?.[row.id] ? [[row.id, effective[row.id]]] : []),
    );
  }

  @Post("me/presence/heartbeat")
  async presenceHeartbeat(@Req() request: UtilityRequest, @Body() body: unknown) {
    const input = presenceHeartbeatRequestSchema.parse(body);
    const user = request.user;
    if (!user) throw new ApiException(401, "unauthenticated", "Sign in to continue");
    if (!this.presenceService) throw new ApiException(503, "service_unavailable", "Presence service is unavailable");
    await this.limit(user.id, "presence-heartbeat", 10);
    await this.presenceService.heartbeat(user.id, `${user.sessionId}:${input.clientId}`, input.active);
    return apiOkResponseSchema.parse({ ok: true });
  }

  @Patch("me/presence")
  async setPresence(@Req() request: UtilityRequest, @Body() body: unknown) {
    const input = presenceSchema.parse(body);
    await this.limit(request.user!.id, "presence-update", 30);
    await this.database.pool.query(
      "UPDATE users.profiles SET appear_offline=$1 WHERE id=$2",
      [input.mode === "offline", request.user!.id],
    );
    return { presence: input.mode };
  }

  @Get("dm/conversations/:roomId/mentions")
  async dmMentions(@Req() request: UtilityRequest, @Param("roomId") roomId: string) {
    const participant = await this.database.pool.query(
      "SELECT 1 FROM dm.participants WHERE conversation_id=$1 AND user_id=$2",
      [roomId, request.user!.id],
    );
    if (!participant.rowCount) throw new ApiException(404, "not_found", "Conversation not found");
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT mention.message_id,message.seq,mention.created_at
       FROM dm.mentions mention
       JOIN dm.messages message ON message.id=mention.message_id
       WHERE mention.conversation_id=$1 AND mention.user_id=$2 AND mention.seen_at IS NULL
       ORDER BY message.seq DESC LIMIT 200`,
      [roomId, request.user!.id],
    );
    return result.rows.map((row) => mentionRecordSchema.parse({
      messageId: row.message_id,
      seq: Number(row.seq),
      createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    }));
  }

  @Post("dm/conversations/:roomId/mentions/seen")
  async markDmMentionsSeen(@Req() request: UtilityRequest, @Param("roomId") roomId: string, @Body() body: unknown) {
    const input = mentionSeenRequestSchema.parse(body);
    if ("all" in input && input.all) {
      await this.database.pool.query(
        "UPDATE dm.mentions SET seen_at=now() WHERE conversation_id=$1 AND user_id=$2 AND seen_at IS NULL",
        [roomId, request.user!.id],
      );
    } else if ("messageIds" in input) {
      await this.database.pool.query(
        `UPDATE dm.mentions SET seen_at=now()
         WHERE conversation_id=$1 AND user_id=$2 AND message_id=ANY($3::text[])`,
        [roomId, request.user!.id, input.messageIds],
      );
    }
    return apiOkResponseSchema.parse({ ok: true });
  }

  @Get("search")
  async search(@Req() request: UtilityRequest, @Query("q") q = "") {
    await this.limit(request.user!.id, "search", 60);
    const term = q.trim().toLowerCase();
    if (term.length < 2) return { people: [], dms: [], communities: [] };
    const people = await this.database.pool.query<Record<string, unknown>>(
      `SELECT profile.id,profile.username,profile.avatar_id FROM users.profiles profile
       WHERE profile.deleted_at IS NULL AND profile.discoverable=true AND lower(profile.username) LIKE $1
         AND NOT EXISTS (
           SELECT 1 FROM users.blocks block
           WHERE (block.blocker_id=$2 AND block.blocked_id=profile.id)
              OR (block.blocker_id=profile.id AND block.blocked_id=$2)
         )
       LIMIT 10`,
      [`%${term}%`, request.user!.id],
    );
    const ranks = await this.ranks.load(people.rows.map((row) => String(row.id)));
    const effectivePresence = await this.presenceService?.effectiveFor(
      request.user?.id,
      people.rows.map((row) => String(row.id)),
    );
    const communities = await this.database.pool.query<Record<string, unknown>>(
      `SELECT id,name,slug,blurb,member_count,category,is_public
       FROM communities.communities
       WHERE deleted_at IS NULL AND is_public=true
         AND (lower(name) LIKE $1 OR lower(slug) LIKE $1)
       LIMIT 10`,
      [`%${term}%`],
    );
    return {
      people: people.rows.map((row) => ({
        kind: "person",
        id: row.id,
        username: row.username,
        rank: ranks.get(String(row.id)) ?? "nobis",
        avatar: avatarReferenceForId(row.avatar_id),
        presence: effectivePresence?.[String(row.id)] ?? "offline",
      })),
      dms: [],
      communities: communities.rows.map((row) => ({ kind: "community", id: row.id, name: row.name, slug: row.slug, blurb: row.blurb, memberCount: row.member_count, category: row.category })),
    };
  }

  @Get("search/suggested")
  async searchSuggested(@Req() request: UtilityRequest) {
    await this.limit(request.user!.id, "search-suggested", 60);
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT profile.id,profile.username,profile.avatar_id,profile.school_name FROM users.profiles profile
       WHERE profile.deleted_at IS NULL AND profile.discoverable=true
         AND NOT EXISTS (
           SELECT 1 FROM users.blocks block
           WHERE (block.blocker_id=$1 AND block.blocked_id=profile.id)
              OR (block.blocker_id=profile.id AND block.blocked_id=$1)
         )
       ORDER BY joined_at DESC LIMIT 8`,
      [request.user!.id],
    );
    const ranks = await this.ranks.load(result.rows.map((row) => String(row.id)));
    const effectivePresence = await this.presenceService?.effectiveFor(
      request.user?.id,
      result.rows.map((row) => String(row.id)),
    );
    return {
      people: result.rows.map((row) => ({
        kind: "person",
        id: row.id,
        username: row.username,
        rank: ranks.get(String(row.id)) ?? "nobis",
        avatar: avatarReferenceForId(row.avatar_id),
        schoolName: row.school_name,
        presence: effectivePresence?.[String(row.id)] ?? "offline",
      })),
      communities: [],
    };
  }

  @Get("discover")
  async discover(@Req() request: UtilityRequest) {
    const birthdays = await this.database.pool.query<Record<string, unknown>>(
      `SELECT profile.id,profile.username,profile.avatar_id,profile.display_name
       FROM users.profiles profile
       WHERE profile.deleted_at IS NULL AND profile.discoverable=true AND profile.birthday_opt_in=true
         AND profile.birthday_md=to_char((now() at time zone 'Africa/Lagos')::date, 'MM-DD')
         AND NOT EXISTS (
           SELECT 1 FROM users.blocks block
           WHERE (block.blocker_id=$1 AND block.blocked_id=profile.id)
              OR (block.blocker_id=profile.id AND block.blocked_id=$1)
         )
       LIMIT 20`,
      [request.user!.id],
    );
    const ranks = await this.ranks.load(birthdays.rows.map((row) => String(row.id)));
    return {
      sections: [{
        id: "birthdays",
        items: birthdays.rows.map((row) => ({ id: row.id, username: row.username, rank: ranks.get(String(row.id)) ?? "nobis", displayName: row.display_name, avatar: avatarReferenceForId(row.avatar_id) })),
      }],
    };
  }

  @Get("stream")
  async stream(@Req() request: UtilityRequest, @Res() reply: FastifyReply) {
    const userId = request.user?.id;
    if (!userId) throw new ApiException(401, "unauthenticated", "Sign in to continue");
    const connectionKey = `stream:connections:${userId}`;
    const connections = await this.redis.client.incr(connectionKey);
    if (connections === 1) await this.redis.client.expire(connectionKey, 120);
    if (connections > 3) {
      await this.redis.client.decr(connectionKey);
      throw new ApiException(429, "too_many_connections", "Too many realtime connections");
    }
    reply.raw.setHeader("Content-Type", "text/event-stream");
    reply.raw.setHeader("Cache-Control", "no-cache");
    reply.raw.setHeader("Connection", "keep-alive");
    reply.raw.write("retry: 3000\n\n");
    const heartbeat = setInterval(() => {
      if (!reply.raw.destroyed) reply.raw.write(": heartbeat\n\n");
    }, 25_000);
    reply.raw.on("close", () => {
      clearInterval(heartbeat);
      void this.redis.client.decr(connectionKey);
    });
    await reply.raw.flushHeaders?.();
  }

  @Put("stream/rooms")
  async subscribeRoom(@Req() request: UtilityRequest, @Body() body: unknown) {
    const input = z.object({ scope: z.enum(["asset", "dm"]), roomId: z.string().min(1).max(128) }).strict().parse(body);
    await this.limit(request.user!.id, "stream-subscribe", 60);
    await this.redis.client.sadd(`stream:rooms:${request.user!.id}`, `${input.scope}:${input.roomId}`);
    return apiOkResponseSchema.parse({ ok: true });
  }

  @Delete("stream/rooms")
  async unsubscribeRoom(@Req() request: UtilityRequest, @Body() body: unknown) {
    const input = z.object({ scope: z.enum(["asset", "dm"]), roomId: z.string().min(1).max(128) }).strict().parse(body);
    await this.redis.client.srem(`stream:rooms:${request.user!.id}`, `${input.scope}:${input.roomId}`);
    return apiOkResponseSchema.parse({ ok: true });
  }

  @Post("discover/people/:id/dismiss")
  async dismissPerson(@Req() request: UtilityRequest) {
    await this.limit(request.user!.id, "discover-dismiss", 30);
    return apiOkResponseSchema.parse({ ok: true });
  }
}
