import { Body, Controller, Get, Param, Patch, Post, Query, Req } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { AuthenticatedUser } from "@square/kernel";
import { ApiException, DatabaseService, RedisRateLimiter } from "@square/kernel";
import { apiOkResponseSchema, assetCardPermissionsSchema, clusterAllPreferenceRequestSchema, createCardRequestSchema, stagedAttachmentResponseSchema } from "@square/shared";
import { Optional } from "@nestjs/common";
import { CardsService } from "./cards.service";

type CardsRequest = FastifyRequest & { user?: AuthenticatedUser };

@Controller()
export class CardsController {
  constructor(
    private readonly database: DatabaseService,
    private readonly cards: CardsService,
    @Optional() private readonly limiter?: RedisRateLimiter,
  ) {}

  private async limit(userId: string, family: string, limit: number): Promise<void> {
    if (!this.limiter) throw new Error("RedisRateLimiter is required for card mutations");
    const result = await this.limiter.consume(family, userId, { limit, windowMs: 60_000 });
    if (!result.allowed) {
      throw new ApiException(429, "rate_limited", "Too many requests. Try again later.", null, Math.ceil(result.retryAfterMs / 1000));
    }
  }

  /** Staged upload for card attachments. Body is the raw file buffer. */
  @Post("cards/attachments")
  async stageAttachment(@Req() request: CardsRequest) {
    const userId = request.user?.id;
    if (!userId) throw new ApiException(401, "unauthenticated", "Sign in to continue");
    await this.limit(userId, "card-attachment-upload", 20);
    const buffer = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
    const filenameHeader = request.headers["x-file-name"];
    const fileName = Array.isArray(filenameHeader)
      ? filenameHeader[0] ?? "attachment"
      : filenameHeader ?? "attachment";
    let name = "attachment";
    try {
      name = decodeURIComponent(fileName);
    } catch {
      name = fileName;
    }
    const contentType = request.headers["content-type"] ?? "application/octet-stream";
    const staged = await this.cards.stageAttachment(request, name, buffer, contentType);
    return stagedAttachmentResponseSchema.parse(staged);
  }

  @Post("assets/:id/cards")
  async createCard(@Param("id") assetId: string, @Req() request: CardsRequest, @Body() body: unknown) {
    if (!request.user?.id) throw new ApiException(401, "unauthenticated", "Sign in to continue");
    await this.limit(request.user.id, "card-create", 10);
    const input = createCardRequestSchema.parse(body);
    return this.cards.createCard(request, assetId, {
      tone: input.tone,
      title: input.title,
      body: input.body,
      attachmentIds: input.attachmentIds ?? [],
      clientMsgId: input.clientMsgId,
      art: input.art ?? null,
      ctaLabel: input.ctaLabel ?? null,
      ctaUrl: input.ctaUrl ?? null,
    });
  }

  @Get("announcements")
  async announcements(@Req() request: CardsRequest, @Query("cursor") cursor?: string, @Query("limit") limit?: string) {
    if (!request.user?.id) throw new ApiException(401, "unauthenticated", "Sign in to continue");
    const parsedLimit = limit ? Number(limit) : 20;
    return this.cards.listAnnouncements(request.user.id, cursor ?? null, Number.isFinite(parsedLimit) ? parsedLimit : 20);
  }

  @Get("assets/:id/card-permissions")
  async cardPermissions(@Param("id") assetId: string, @Req() request: CardsRequest) {
    if (!request.user?.id) throw new ApiException(401, "unauthenticated", "Sign in to continue");
    const result = await this.cards.cardPermissions(assetId, request.user.id);
    return assetCardPermissionsSchema.parse(result);
  }

  /** Per-user, per-cluster "Notify me for @all" opt-out (default on). */
  @Patch("me/communities/:communityId/all-preference")
  async setAllPreference(
    @Param("communityId") communityId: string,
    @Req() request: CardsRequest,
    @Body() body: unknown,
  ) {
    if (!request.user?.id) throw new ApiException(401, "unauthenticated", "Sign in to continue");
    const input = clusterAllPreferenceRequestSchema.parse(body);
    await this.limit(request.user.id, "cluster-all-pref", 30);
    await this.database.pool.query(
      `INSERT INTO notifications.cluster_all_preferences (community_id,user_id,notify_all,updated_at)
       VALUES ($1,$2,$3,now())
       ON CONFLICT (community_id,user_id) DO UPDATE SET notify_all=EXCLUDED.notify_all,updated_at=now()`,
      [communityId, request.user.id, input.notifyAll],
    );
    return apiOkResponseSchema.parse({ ok: true });
  }
}
