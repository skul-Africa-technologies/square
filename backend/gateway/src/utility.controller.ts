import { createHash, createHmac, randomBytes } from "node:crypto";
import { Body, Controller, Delete, Get, Inject, Optional, Param, Patch, Post, Put, Query, Req, Res } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { FastifyReply } from "fastify";
import type { AuthenticatedUser, BackendConfig } from "@square/kernel";
import { ApiException, DatabaseService, Public, RedisRateLimiter, RedisService } from "@square/kernel";
import { z } from "zod";
import {
  apiOkResponseSchema,
  clientErrorReportRequestSchema,
  discoverResponseSchema,
  feedbackRequestSchema,
  mentionRecordSchema,
  mentionSeenRequestSchema,
  presenceHeartbeatRequestSchema,
  uploadSignRequestSchema,
  uploadSignResponseSchema,
  searchPageSchema,
  searchQuerySchema,
  searchSuggestedSchema,
  upcomingEventsPageSchema,
  upcomingEventsQuerySchema,
  newSchoolQuerySchema,
  newSchoolPageSchema,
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
const searchCursorSchema = z.object({ key: z.string().max(200), id: z.string().min(1).max(128) }).strict();
const schoolCursorSchema = z.object({
  priority: z.number().int().min(0).max(1),
  joinedAt: z.string().datetime(),
  id: z.string().min(1).max(128),
}).strict();

function decodeCursor<T>(cursor: string | undefined, schema: z.ZodType<T>): T | null {
  if (!cursor) return null;
  try {
    return schema.parse(JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")));
  } catch {
    throw new ApiException(400, "invalid_cursor", "Invalid search cursor");
  }
}

function encodeCursor(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function prefixPattern(value: string): string {
  return `${value.replace(/[\\%_]/g, "\\$&")}%`;
}

function boundedLimit(value: string | undefined, defaultValue: number): number {
  if (value === undefined) return defaultValue;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return defaultValue;
  return Math.max(1, Math.min(20, Math.floor(parsed)));
}

function sanitizeClientErrorMessage(value: string): string {
  return value
    .replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/\b[\w.%+-]+@[\w.-]+\.[A-Z]{2,}\b/gi, "[email]")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi, "[id]")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .trim()
    .slice(0, 1_000);
}

function sanitizeClientErrorStack(value: string | undefined): string | undefined {
  if (!value) return undefined;
  return value
    .replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/\b[\w.%+-]+@[\w.-]+\.[A-Z]{2,}\b/gi, "[email]")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi, "[id]")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .trim()
    .slice(0, 6_000);
}

function sanitizeClientErrorRoute(value: string): string {
  const segments = value.split(/[?#]/, 1)[0].split("/").filter(Boolean);
  if (segments.length === 0) return "/";
  const staticTopLevel = new Set([
    "home", "login", "signup", "messages", "inbox", "explore", "search",
    "settings", "dm", "c", "u", "install",
  ]);
  return `/${segments.map((segment, index) => {
    if (index === 0 && staticTopLevel.has(segment)) return segment;
    if (segments[0] === "settings" && index === 1 &&
      ["profile", "account", "notifications"].includes(segment)) return segment;
    return ":id";
  }).join("/")}`;
}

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

  private async suggestedPeople(userId: string, limit: number) {
    const result = await this.database.pool.query<Record<string, unknown>>(
        `SELECT profile.id,profile.username,profile.avatar_id,profile.school_name,profile.verified_student
         FROM users.profiles profile
         JOIN identity.accounts account ON account.id=profile.id AND account.status='active'
         WHERE profile.id<>$1 AND profile.deleted_at IS NULL AND profile.discoverable=true
           AND NOT EXISTS (
             SELECT 1 FROM users.blocks block
             WHERE (block.blocker_id=$1 AND block.blocked_id=profile.id)
                OR (block.blocker_id=profile.id AND block.blocked_id=$1)
           )
         ORDER BY profile.joined_at DESC,profile.id ASC
         LIMIT $2`,
        [userId, limit],
      );
    const ranks = await this.ranks.load(result.rows.map((row) => String(row.id)));
    const presence = await this.presenceService?.effectiveFor(
      userId,
      result.rows.map((row) => String(row.id)),
    );
    return result.rows.map((row) => ({
      kind: "person",
      id: row.id,
      username: row.username,
      rank: ranks.get(String(row.id)) ?? "nobis",
      ...(row.school_name ? { schoolName: String(row.school_name) } : {}),
      ...(row.avatar_id ? { avatar: avatarReferenceForId(row.avatar_id) } : {}),
      verifiedStudent: row.verified_student === true,
      presence: presence?.[String(row.id)] ?? "offline",
    }));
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
  async search(
    @Req() request: UtilityRequest,
    @Query("q") q = "",
    @Query("type") typeValue = "people",
    @Query("limit") limitValue?: string,
    @Query("cursor") cursorValue?: string,
  ) {
    const query = searchQuerySchema.parse({
      q,
      type: typeValue,
      limit: boundedLimit(limitValue, 3),
      cursor: cursorValue,
    });
    const userId = request.user!.id;
    await this.limit(userId, "search", 30);
    if (query.q.length < 2) {
      return searchPageSchema.parse({ items: [], nextCursor: null, hasMore: false });
    }

    const limit = query.limit;
    const cursor = decodeCursor(query.cursor, searchCursorSchema);
    const pattern = prefixPattern(query.q.toLowerCase());
    if (query.type === "people") {
      const result = await this.database.pool.query<Record<string, unknown>>(
        `SELECT profile.id,profile.username,profile.display_name,profile.school_name,profile.avatar_id
         FROM users.profiles profile
         JOIN identity.accounts account ON account.id=profile.id AND account.status='active'
         WHERE profile.id<>$2 AND profile.deleted_at IS NULL AND profile.discoverable=true
           AND (lower(profile.username) LIKE $1 OR
             (profile.display_name IS NOT NULL AND lower(profile.display_name) LIKE $1))
           AND ($3::text IS NULL OR (lower(profile.username),profile.id)>($3::text,$4::text))
           AND NOT EXISTS (
             SELECT 1 FROM users.blocks block
             WHERE (block.blocker_id=$2 AND block.blocked_id=profile.id)
                OR (block.blocker_id=profile.id AND block.blocked_id=$2)
           )
         ORDER BY lower(profile.username),profile.id
         LIMIT $5`,
        [pattern, userId, cursor?.key ?? null, cursor?.id ?? null, limit + 1],
      );
      const hasMore = result.rows.length > limit;
      const rows = result.rows.slice(0, limit);
      const ranks = await this.ranks.load(rows.map((row) => String(row.id)));
      const presence = await this.presenceService?.effectiveFor(userId, rows.map((row) => String(row.id)));
      const items = rows.map((row) => ({
        kind: "person",
        id: row.id,
        username: row.username,
        rank: ranks.get(String(row.id)) ?? "nobis",
        ...(row.school_name ? { schoolName: String(row.school_name) } : {}),
        ...(row.avatar_id ? { avatar: avatarReferenceForId(row.avatar_id) } : {}),
        presence: presence?.[String(row.id)] ?? "offline",
      }));
      const last = rows.at(-1);
      return searchPageSchema.parse({
        items,
        hasMore,
        nextCursor: hasMore && last
          ? encodeCursor({ key: String(last.username).toLowerCase(), id: String(last.id) })
          : null,
      });
    }

    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT community.id,community.name,community.slug,community.blurb,
              community.member_count,community.category
       FROM communities.communities community
       WHERE community.deleted_at IS NULL AND community.is_public=true
         AND (lower(community.name) LIKE $1 OR lower(community.slug) LIKE $1)
         AND ($2::text IS NULL OR (lower(community.name),community.id)>($2::text,$3::text))
       ORDER BY lower(community.name),community.id
       LIMIT $4`,
      [pattern, cursor?.key ?? null, cursor?.id ?? null, limit + 1],
    );
    const hasMore = result.rows.length > limit;
    const rows = result.rows.slice(0, limit);
    const items = rows.map((row) => ({
      kind: "community",
      id: row.id,
      name: row.name,
      slug: row.slug,
      ...(row.blurb ? { blurb: row.blurb } : {}),
      memberCount: Number(row.member_count ?? 0),
      ...(row.category ? { category: row.category } : {}),
    }));
    const last = rows.at(-1);
    return searchPageSchema.parse({
      items,
      hasMore,
      nextCursor: hasMore && last
        ? encodeCursor({ key: String(last.name).toLowerCase(), id: String(last.id) })
        : null,
    });
  }

  @Get("search/suggested")
  async searchSuggested(@Req() request: UtilityRequest) {
    await this.limit(request.user!.id, "search", 30);
    return searchSuggestedSchema.parse({
      people: await this.suggestedPeople(request.user!.id, 3),
      communities: [],
    });
  }

  @Get("discover/new-students")
  async newFromSchool(
    @Req() request: UtilityRequest,
    @Query("cursor") cursorValue?: string,
    @Query("limit") limitValue?: string,
  ) {
    const userId = request.user!.id;
    const query = newSchoolQuerySchema.parse({
      cursor: cursorValue,
      limit: boundedLimit(limitValue, 8),
    });
    const limit = query.limit;
    const cacheKey = `discover:new-school:${userId}:${limit}:${query.cursor ?? "first"}`;
    await this.limit(userId, "new-from-school", 30);
    const cached = await this.redis.client.get(cacheKey);
    if (cached) {
      let cachedValue: unknown;
      try {
        cachedValue = JSON.parse(cached);
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
      const parsed = newSchoolPageSchema.safeParse(cachedValue);
      if (parsed.success) return parsed.data;
      await this.redis.client.del(cacheKey);
    }
    const cursor = decodeCursor(query.cursor, schoolCursorSchema);
    const viewer = await this.database.pool.query<{ school_id: string | null }>(
      "SELECT school_id FROM users.profiles WHERE id=$1 AND deleted_at IS NULL",
      [userId],
    );
    const schoolId = viewer.rows[0]?.school_id ?? null;
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT profile.id,profile.username,profile.display_name,profile.school_name,profile.avatar_id,
              profile.verified_student,
              profile.joined_at,
              CASE WHEN $2::text IS NOT NULL AND profile.school_id=$2 THEN 0 ELSE 1 END AS school_priority
       FROM users.profiles profile
       JOIN identity.accounts account ON account.id=profile.id AND account.status='active'
       WHERE profile.id<>$1 AND profile.deleted_at IS NULL AND profile.discoverable=true
         AND profile.joined_at>=now()-interval '14 days'
         AND ($6::boolean OR ($2::text IS NOT NULL AND profile.school_id=$2))
         AND ($3::integer IS NULL OR
           CASE WHEN $2::text IS NOT NULL AND profile.school_id=$2 THEN 0 ELSE 1 END>$3
           OR (CASE WHEN $2::text IS NOT NULL AND profile.school_id=$2 THEN 0 ELSE 1 END=$3
             AND (profile.joined_at<$4::timestamptz OR
               (profile.joined_at=$4::timestamptz AND profile.id>$5::text))))
         AND NOT EXISTS (
           SELECT 1 FROM users.blocks block
           WHERE (block.blocker_id=$1 AND block.blocked_id=profile.id)
              OR (block.blocker_id=profile.id AND block.blocked_id=$1)
         )
         AND NOT EXISTS (
           SELECT 1
           FROM dm.participants mine
           JOIN dm.participants peer ON peer.conversation_id=mine.conversation_id AND peer.user_id=profile.id
           JOIN dm.messages message ON message.conversation_id=mine.conversation_id
           WHERE mine.user_id=$1
         )
       ORDER BY school_priority,profile.joined_at DESC,profile.id ASC
       LIMIT $7`,
      [
        userId, schoolId, cursor?.priority ?? null, cursor?.joinedAt ?? null, cursor?.id ?? null,
        this.config.NEW_FROM_SCHOOL_FILL_FROM_ALL, limit + 1,
      ],
    );
    const hasMore = result.rows.length > limit;
    const rows = result.rows.slice(0, limit);
    const ranks = await this.ranks.load(rows.map((row) => String(row.id)));
    const items = rows.map((row) => ({
      id: String(row.id),
      username: String(row.username),
      rank: ranks.get(String(row.id)) ?? "nobis",
      ...(row.display_name ? { displayName: String(row.display_name) } : {}),
      ...(row.school_name ? { schoolName: String(row.school_name) } : {}),
      ...(row.avatar_id ? { avatar: avatarReferenceForId(row.avatar_id) } : {}),
      verifiedStudent: row.verified_student === true,
    }));
    const last = rows.at(-1);
    const page = newSchoolPageSchema.parse({
      items,
      hasMore,
      nextCursor: hasMore && last
        ? encodeCursor({
          priority: Number(last.school_priority),
          joinedAt: last.joined_at instanceof Date ? last.joined_at.toISOString() : String(last.joined_at),
          id: String(last.id),
        })
        : null,
    });
    await this.redis.client.set(cacheKey, JSON.stringify(page), "EX", 60);
    return page;
  }

  @Get("events/upcoming")
  async upcomingEvents(@Req() request: UtilityRequest, @Query("limit") limitValue?: string) {
    if (!this.config.EVENTS_ENABLED) {
      return upcomingEventsPageSchema.parse({ items: [] });
    }
    await this.limit(request.user!.id, "events-upcoming", 30);
    const { limit } = upcomingEventsQuerySchema.parse({
      limit: boundedLimit(limitValue, 3),
    });
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT event.id,event.title,community.name AS community_name,community.slug AS community_slug,
              event.starts_at,event.place
       FROM events.events event
       JOIN assets.assets asset ON asset.id=event.asset_id AND asset.deleted_at IS NULL
       JOIN communities.communities community
         ON community.id=asset.community_id AND community.deleted_at IS NULL AND community.is_public=true
       JOIN communities.memberships membership
         ON membership.community_id=community.id AND membership.user_id=$1
       WHERE event.cancelled_at IS NULL AND event.starts_at>now()
         AND membership.role=ANY(asset.can_read_roles)
         AND (NOT asset.hidden_from_members OR membership.role IN ('owner','admin'))
       ORDER BY event.starts_at,event.id
       LIMIT $2`,
      [request.user!.id, limit],
    );
    return upcomingEventsPageSchema.parse({
      items: result.rows.map((row) => ({
        id: row.id,
        title: row.title,
        communityName: row.community_name,
        communitySlug: row.community_slug,
        date: row.starts_at instanceof Date ? row.starts_at.toISOString() : String(row.starts_at),
        ...(row.place ? { place: String(row.place) } : {}),
      })),
    });
  }

  @Get("discover")
  async discover(@Req() request: UtilityRequest) {
    const birthdays = await this.database.pool.query<Record<string, unknown>>(
      `SELECT profile.id,profile.username,profile.avatar_id,profile.display_name,profile.verified_student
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
    const people = await this.suggestedPeople(request.user!.id, 5);
    return discoverResponseSchema.parse({
      sections: [
        {
          id: "birthdays",
          items: birthdays.rows.map((row) => ({ id: row.id, username: row.username, rank: ranks.get(String(row.id)) ?? "nobis", displayName: row.display_name, avatar: avatarReferenceForId(row.avatar_id), verifiedStudent: row.verified_student === true })),
        },
        { id: "peopleYouMayKnow", items: people.map((person) => ({ ...person, canMessage: true })) },
      ],
    });
  }

  @Post("client-errors")
  @Public()
  async clientError(@Req() request: UtilityRequest, @Body() body: unknown) {
    const input = clientErrorReportRequestSchema.parse(body);
    if (Buffer.byteLength(JSON.stringify(input), "utf8") > 8 * 1024) {
      throw new ApiException(413, "request_too_large", "Client error reports must be 8 KB or smaller");
    }
    const rateLimitKey = createHash("sha256").update(request.ip || "unknown").digest("hex");
    const limited = await this.limiter.consume("client-error", rateLimitKey, {
      limit: 10,
      windowMs: 60_000,
    });
    if (!limited.allowed) {
      throw new ApiException(429, "rate_limited", "Too many client error reports.", null, Math.ceil(limited.retryAfterMs / 1000));
    }

    console.warn("client.error", JSON.stringify({
      route: sanitizeClientErrorRoute(input.route),
      message: sanitizeClientErrorMessage(input.message),
      stack: sanitizeClientErrorStack(input.stack),
      buildId: input.buildId,
      userAgent: input.userAgent.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 512),
      requestId: request.id,
    }));
    return apiOkResponseSchema.parse({ ok: true });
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
    reply.raw.setHeader("Cache-Control", "no-cache, no-transform");
    reply.raw.setHeader("Connection", "keep-alive");
    reply.raw.setHeader("X-Accel-Buffering", "no");
    reply.raw.write("retry: 3000\n\n");
    reply.raw.write(`: ${" ".repeat(2048)}\n\n`);
    await reply.raw.flushHeaders?.();
    const heartbeat = setInterval(() => {
      if (!reply.raw.destroyed) reply.raw.write(": heartbeat\n\n");
    }, 15_000);
    let noticeCursor = new Date().toISOString();
    const sendNotices = async () => {
      if (reply.raw.destroyed) return;
      try {
        const notices = await this.database.pool.query<Record<string, unknown>>(
          `SELECT id,community_id,kind,title,body,data,created_at
           FROM notifications.notices
           WHERE user_id=$1 AND created_at>$2
           ORDER BY created_at,id LIMIT 20`,
          [userId, noticeCursor],
        );
        for (const notice of notices.rows) {
          noticeCursor = notice.created_at instanceof Date ? notice.created_at.toISOString() : String(notice.created_at);
          reply.raw.write(`id: ${String(notice.id)}\nevent: notice\ndata: ${JSON.stringify({
            id: String(notice.id),
            communityId: notice.community_id ? String(notice.community_id) : null,
            kind: String(notice.kind),
            title: String(notice.title),
            body: String(notice.body ?? ""),
            data: notice.data ?? {},
            createdAt: noticeCursor,
          })}\n\n`);
        }
      } catch {
        // A notice poll failure must not close the stream.
      }
    };
    const noticeTimer = setInterval(() => void sendNotices(), 15_000);
    reply.raw.on("close", () => {
      clearInterval(heartbeat);
      clearInterval(noticeTimer);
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
