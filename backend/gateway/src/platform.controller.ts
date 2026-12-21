import { createHash, randomBytes, randomUUID } from "node:crypto";
import sharp from "sharp";
import { Body, Controller, Delete, Get, HttpCode, Inject, Optional, Param, Patch, Post, Put, Query, Req } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { AuthenticatedUser, BackendConfig } from "@square/kernel";
import { ApiException, DatabaseService, OptionalAuth, Public, RedisRateLimiter } from "@square/kernel";
import {
  ASSET_CATALOG,
  DEFAULT_ASSETS,
  ASSET_CATEGORY_ORDER,
  effectiveAssetIcon,
  communityDetailSchema,
  communityImageResponseSchema,
  communityMembersSchema,
  communityRoleSchema,
  communitySchema,
  communityInviteListSchema,
  communityInviteCreateResponseSchema,
  communityInvitePreviewSchema,
  addCommunityAssetRequestSchema,
  createCommunityRequestSchema,
  createCommunityInviteRequestSchema,
  assetSchema,
  transferCommunityOwnershipRequestSchema,
  updateCommunityMemberRequestSchema,
  updateCommunityRequestSchema,
  updateCommunityAssetRequestSchema,
  updateAssetPermissionsRequestSchema,
  apiOkResponseSchema,
  deleteCommunityResponseSchema,
} from "@square/shared";
import { z } from "zod";
import { PublicRankCacheService } from "./public-rank-cache.service";
import { avatarReferenceForId } from "./avatar-media";
import { PresenceService } from "./presence.service";
import { BACKEND_CONFIG } from "./tokens";
import { assertRecentAuthentication } from "./session-freshness";
import {
  MEDIA_STORAGE_MISCONFIGURED,
  describeCloudinaryError,
  hasCloudinaryCredentials,
  uploadImageBuffer,
} from "./cloudinary";

type PlatformRequest = FastifyRequest & { user?: AuthenticatedUser };

const MAX_COMMUNITY_ICON_PIXELS = 40_000_000;
const joinRequestDecisionSchema = z.object({ approve: z.boolean() }).strict();
const joinBodySchema = z.object({ acceptRulesVersion: z.number().int().min(0).optional() }).strict();
const assetOrderSchema = z.object({ assetIds: z.array(z.string().min(1).max(128)).min(1).max(100) }).strict();
const exploreQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(60).optional(),
  sort: z.enum(["top", "new"]).default("top"),
  school: z.string().trim().max(200).optional(),
  cursor: z.string().min(1).max(128).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
}).strict();
function inviteCodeHash(code: string) {
  return createHash("sha256").update(code).digest("hex");
}

@Controller()
export class PlatformController {
  constructor(
    private readonly database: DatabaseService,
    private readonly publicRanks: PublicRankCacheService,
    @Inject(BACKEND_CONFIG) private readonly config: BackendConfig,
    @Optional() private readonly limiter?: RedisRateLimiter,
    @Optional() private readonly presence?: PresenceService,
  ) {}

  private async limit(key: string, family: string, limit: number): Promise<void> {
    await this.limitWindow(key, family, limit, 60_000);
  }

  private async limitWindow(key: string, family: string, limit: number, windowMs: number): Promise<void> {
    if (!this.limiter) throw new Error("RedisRateLimiter is required for community operations");
    const result = await this.limiter.consume(family, key, { limit, windowMs });
    if (!result.allowed) {
      throw new ApiException(429, "rate_limited", "Too many requests. Try again later.", null, Math.ceil(result.retryAfterMs / 1000));
    }
  }

  @Get("asset-catalog")
  async catalog(@Req() request: PlatformRequest) {
    if (!request.user) throw new ApiException(401, "unauthenticated", "Sign in to continue");
    return [...DEFAULT_ASSETS, ...ASSET_CATALOG];
  }

  @Post("communities")
  async createCommunity(@Req() request: PlatformRequest, @Body() body: unknown) {
    const input = createCommunityRequestSchema.parse(body);
    await this.limit(request.user!.id, "community-create", 5);
    const name = input.name;
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
    if (!slug) throw new ApiException(400, "validation_failed", "Cluster slug is invalid", "name");
    const id = randomUUID();
    try {
      await this.database.transaction(async (client) => {
        await client.query(
          `INSERT INTO communities.communities (id,slug,name,blurb,description,guidelines,category,school_name,avatar,is_public,join_policy,member_count)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,1)`,
          [id, slug, name, input.blurb ?? "", input.description ?? "",
            input.guidelines ?? "", input.category ?? "Community", input.schoolName ?? "", name.slice(0, 2).toUpperCase(),
            input.isPublic !== false, input.joinPolicy ?? "open"],
        );
        await client.query(
          "INSERT INTO communities.memberships (community_id,user_id,role) VALUES ($1,$2,'owner')",
          [id, request.user?.id],
        );
        for (const [order, entry] of DEFAULT_ASSETS.entries()) {
          await client.query(
            `INSERT INTO assets.assets (
              id,community_id,catalog_key,name,slug,kind,category,description,is_default,
              hidden_from_members,can_read_roles,can_post_roles,can_pin_roles,is_public,sort_order
            ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true,$9,$10,$11,$12,true,$13)`,
            [randomUUID(), id, entry.key, entry.name, entry.key, entry.kind, entry.category,
              entry.description, entry.hiddenFromMembers ?? false,
              entry.permissions.canRead, entry.permissions.canPost, entry.permissions.canPin, order],
          );
        }
      });
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "23505") {
        throw new ApiException(409, "already_exists", "A cluster with that name already exists");
      }
      throw error;
    }
    return communityDetailSchema.parse(await this.communityDetailById(id, request.user?.id ?? ""));
  }

  private async communityDetailById(id: string, userId: string) {
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT c.id,c.slug,c.name,c.blurb,c.description,c.guidelines,c.category,c.school_name,c.avatar,
              c.icon_url,c.icon_thumb_url,c.icon_version,c.banner_url,c.is_public,c.allow_member_cards,c.allow_member_all,c.join_policy,c.member_count,
              c.online_count,m.role
       FROM communities.communities c
       LEFT JOIN communities.memberships m ON m.community_id=c.id AND m.user_id=$2
       WHERE c.id=$1 AND c.deleted_at IS NULL`,
      [id, userId],
    );
    const row = result.rows[0];
    if (!row) throw new ApiException(404, "not_found", "Cluster not found");
    const assetsResult = await this.database.pool.query<Record<string, unknown>>(
      `SELECT asset.id,asset.community_id,asset.name,asset.slug,asset.kind,asset.category,
              asset.description,asset.catalog_key,asset.is_default,asset.sort_order,
              asset.hidden_from_members,asset.can_read_roles,asset.can_post_roles,
              asset.can_pin_roles,asset.unread_count,asset.icon
       FROM assets.assets asset
       LEFT JOIN communities.memberships membership
         ON membership.community_id=asset.community_id AND membership.user_id=$2
       WHERE asset.community_id=$1 AND asset.deleted_at IS NULL
         AND (asset.is_public OR membership.role IS NOT NULL)
         AND (
           (membership.role IS NOT NULL AND membership.role=ANY(asset.can_read_roles))
           OR (membership.role IS NULL AND asset.is_public AND 'member'=ANY(asset.can_read_roles))
         )
         AND (
           asset.hidden_from_members=false OR
           membership.role IN ('owner','admin')
         )
       ORDER BY asset.sort_order,asset.name`,
      [id, userId],
    );
    const role = row.role === "owner" || row.role === "admin" || row.role === "member"
      ? row.role
      : null;
    const iconVersion = Number(row.icon_version ?? 1);
    const withIconVersion = (url: unknown) =>
      typeof url === "string" ? `${url}${url.includes("?") ? "&" : "?"}v=${iconVersion}` : undefined;
    return communityDetailSchema.parse({
      community: communitySchema.parse({
        id: row.id,
        slug: row.slug,
        name: row.name,
        blurb: row.blurb,
        description: row.description ?? undefined,
        guidelines: row.guidelines ?? undefined,
        category: row.category ?? "Community",
        schoolName: row.school_name ?? undefined,
        avatar: row.avatar ?? undefined,
        iconUrl: withIconVersion(row.icon_url),
        iconThumbUrl: withIconVersion(row.icon_thumb_url),
        iconVersion,
        bannerUrl: row.banner_url ?? undefined,
        memberCount: Number(row.member_count ?? 0),
        onlineCount: Number(row.online_count ?? 0),
        isPublic: row.is_public !== false,
        allowMemberCards: (row as { allow_member_cards?: boolean }).allow_member_cards !== false,
        allowMemberAll: (row as { allow_member_all?: boolean }).allow_member_all !== false,
        joinPolicy: row.join_policy,
        joined: role !== null,
        role,
      }),
      assets: assetsResult.rows.map((asset) => ({
        id: asset.id,
        communityId: asset.community_id,
        name: asset.name,
        slug: asset.slug,
        kind: asset.kind,
        category: asset.category,
        description: asset.description ?? undefined,
        catalogKey: asset.catalog_key,
        isDefault: asset.is_default,
        order: Number(asset.sort_order ?? 0),
        hiddenFromMembers: asset.hidden_from_members,
        icon: effectiveAssetIcon({ icon: asset.icon as string | null, catalogKey: asset.catalog_key as string | undefined, slug: asset.slug as string }),
        permissions: {
          canRead: asset.can_read_roles ?? [],
          canPost: asset.can_post_roles ?? [],
          canPin: asset.can_pin_roles ?? [],
        },
        unreadCount: Number(asset.unread_count ?? 0),
      })),
    });
  }

  @Get("communities/:slug")
  @Public()
  @OptionalAuth()
  async community(@Param("slug") slug: string, @Req() request: PlatformRequest) {
    const result = await this.database.pool.query<{ id: string }>(
      `SELECT c.id
       FROM communities.communities c
       LEFT JOIN communities.memberships m ON m.community_id=c.id AND m.user_id=$2
       WHERE (c.slug=$1 OR c.id=$1) AND c.deleted_at IS NULL
         AND (c.is_public OR m.role IS NOT NULL)`,
      [slug, request.user?.id ?? ""],
    );
    if (!result.rows[0]) throw new ApiException(404, "not_found", "Cluster not found");
    return communityDetailSchema.parse(
      await this.communityDetailById(result.rows[0].id, request.user?.id ?? ""),
    );
  }

  @Get("communities/:slug/preview")
  @Public()
  @OptionalAuth()
  async communityPreview(@Param("slug") slug: string, @Req() request: PlatformRequest) {
    const result = await this.database.pool.query<{ id: string }>(
      `SELECT c.id
       FROM communities.communities c
       LEFT JOIN communities.memberships m ON m.community_id=c.id AND m.user_id=$2
       WHERE (c.slug=$1 OR c.id=$1) AND c.deleted_at IS NULL
         AND (c.is_public OR m.role IS NOT NULL)`,
      [slug, request.user?.id ?? ""],
    );
    if (!result.rows[0]) throw new ApiException(404, "not_found", "Cluster not found");
    return communityDetailSchema.parse(
      await this.communityDetailById(result.rows[0].id, request.user?.id ?? ""),
    );
  }

  @Post("communities/:id/media/:kind")
  @HttpCode(200)
  async uploadCommunityImage(
    @Param("id") id: string,
    @Param("kind") kind: string,
    @Body() body: unknown,
    @Req() request: PlatformRequest,
  ) {
    if (kind !== "icon" && kind !== "banner") {
      throw new ApiException(400, "validation_failed", "Image kind must be icon or banner", "kind");
    }
    await this.limit(request.user!.id, "community-media", 10);
    const maxBytes = kind === "icon" ? 5 * 1024 * 1024 : 4 * 1024 * 1024;
    const image = body;
    if (!Buffer.isBuffer(image) || image.length === 0 || image.length > maxBytes) {
      throw new ApiException(400, "validation_failed", `Cluster ${kind} must be a non-empty image no larger than ${maxBytes / 1024 / 1024} MB`, "file");
    }
    const contentType = request.headers["content-type"];
    if (
      contentType !== "image/png" &&
      contentType !== "image/jpeg" &&
      contentType !== "image/webp"
    ) {
      throw new ApiException(400, "validation_failed", "Only PNG, JPG, and WebP images are supported", "file");
    }
    const validMagicBytes =
      (contentType === "image/png" && image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ||
      (contentType === "image/jpeg" && image.length >= 3 && image[0] === 0xff && image[1] === 0xd8 && image[2] === 0xff) ||
      (contentType === "image/webp" && image.toString("ascii", 0, 4) === "RIFF" && image.toString("ascii", 8, 12) === "WEBP");
    if (!validMagicBytes) {
      throw new ApiException(400, "validation_failed", "Image content does not match its file type", "file");
    }
    if (!this.config.UPLOADS_ENABLED) throw new ApiException(403, "uploads_disabled", "Uploads are unavailable");
    if (!hasCloudinaryCredentials(this.config)) {
      throw new ApiException(503, MEDIA_STORAGE_MISCONFIGURED, "Couldn't upload the photo. Please try again.");
    }
    const community = await this.database.pool.query<{ id: string; role: string }>(
      `SELECT community.id FROM communities.communities community
       JOIN communities.memberships membership ON membership.community_id=community.id
       WHERE (community.id=$1 OR community.slug=$1) AND community.deleted_at IS NULL
         AND membership.user_id=$2 AND membership.role IN ('owner','admin')`,
      [id, request.user?.id],
    );
    const communityRow = community.rows[0];
    if (!communityRow) throw new ApiException(404, "not_found", "Cluster not found or you cannot edit it");
    if (kind === "icon") {
      await this.limitWindow(`${communityRow.id}:${request.user!.id}`, "community-icon", 5, 60 * 60_000);
      const metadata = await sharp(image, { animated: true, limitInputPixels: 1_000_000_000 })
        .metadata()
        .catch(() => {
          throw new ApiException(400, "validation_failed", "The cluster icon is not a readable image", "file");
        });
      const expectedFormat = contentType === "image/jpeg" ? "jpeg" : contentType.slice(6);
      if (metadata.format !== expectedFormat || (metadata.pages ?? 1) > 1) {
        throw new ApiException(400, "validation_failed", "Use a non-animated PNG, JPG, or WebP image", "file");
      }
      const { width, height } = metadata;
      if (!width || !height) {
        throw new ApiException(400, "validation_failed", "The cluster icon is not a readable image", "file");
      }
      if (width * height > MAX_COMMUNITY_ICON_PIXELS) {
        throw new ApiException(400, "validation_failed", "Image is too large to process (maximum 40 megapixels)", "file");
      }
      if (Math.min(width, height) < 256) {
        throw new ApiException(400, "validation_failed", `Cluster icons must be at least 256 pixels on the shortest side; received ${width} x ${height}`, "file");
      }
    }

    const folder = `square/communities/${communityRow.id}`;
    const publicId = kind;
    let uploadBuffer = image;
    if (kind === "icon") {
      try {
        const resized = await sharp(image, {
          animated: false,
          limitInputPixels: MAX_COMMUNITY_ICON_PIXELS,
        })
          .rotate()
          .resize(1024, 1024, { fit: "inside", withoutEnlargement: true })
          .toBuffer({ resolveWithObject: true });
        const side = Math.min(resized.info.width, resized.info.height);
        const left = Math.floor((resized.info.width - side) / 2);
        const top = Math.floor((resized.info.height - side) / 2);
        uploadBuffer = await sharp(resized.data)
          .extract({ left, top, width: side, height: side })
          .webp({ quality: 90 })
          .toBuffer();
      } catch {
        throw new ApiException(400, "validation_failed", "The cluster icon could not be processed", "file");
      }
    }
    let cloudResult: Awaited<ReturnType<typeof uploadImageBuffer>>;
    try {
      // The official Cloudinary SDK signs the upload; do not sign by hand.
      cloudResult = await uploadImageBuffer(this.config, uploadBuffer, {
        folder,
        public_id: publicId,
        overwrite: true,
        timeout: 45_000,
      });
    } catch (error) {
      const failure = describeCloudinaryError(error);
      console.error(`community-media upload: cloudinary ${failure.code} ${failure.detail}`);
      throw new ApiException(failure.status, failure.code, failure.message);
    }
    if (typeof cloudResult.secure_url !== "string" || cloudResult.secure_url.length === 0) {
      throw new ApiException(502, "media_upload_failed", "Cluster image storage returned an invalid response");
    }
    const cloudUrl = cloudResult.secure_url;
    const optimize = (width: number, height?: number) => cloudUrl.replace(
      "/upload/",
      `/upload/${height ? `c_fill,g_center,w_${width},h_${height}` : `c_limit,w_${width}`},f_webp,q_auto/`,
    );
    if (!cloudUrl.includes("/upload/")) {
      throw new ApiException(502, "media_upload_failed", "Cluster image storage returned an invalid URL");
    }
    if (kind === "icon") {
      const iconUrl = optimize(512, 512);
      const iconThumbUrl = optimize(64, 64);
      const updated = await this.database.pool.query<{ icon_version: number }>(
        "UPDATE communities.communities SET icon_url=$1,icon_thumb_url=$2,icon_version=icon_version+1 WHERE id=$3 RETURNING icon_version",
        [iconUrl, iconThumbUrl, communityRow.id],
      );
      return communityImageResponseSchema.parse({
        kind,
        iconUrl,
        iconThumbUrl,
        iconVersion: Number(updated.rows[0]?.icon_version ?? 1),
      });
    }
    const bannerUrl = optimize(1200);
    await this.database.pool.query(
      "UPDATE communities.communities SET banner_url=$1 WHERE id=$2",
      [bannerUrl, communityRow.id],
    );
    return communityImageResponseSchema.parse({ kind, bannerUrl });
  }

  @Patch("communities/:slug")
  async updateCommunity(
    @Param("slug") slug: string,
    @Req() request: PlatformRequest,
    @Body() body: unknown,
  ) {
    const input = updateCommunityRequestSchema.safeParse(body);
    if (!input.success) {
      const issue = input.error.issues[0];
      throw new ApiException(400, "validation_failed", issue?.message ?? "Invalid cluster", issue?.path.join(".") || null);
    }
    const name = input.data.name;
    const nextSlug = name?.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
    if (name && !nextSlug) throw new ApiException(400, "validation_failed", "Cluster slug is invalid", "name");
    try {
      const result = await this.database.pool.query<Record<string, unknown>>(
        `UPDATE communities.communities community SET
           name=COALESCE($1,community.name),
           slug=COALESCE($2,community.slug),
           blurb=COALESCE($3,community.blurb),
           description=COALESCE($4,community.description),
           guidelines=COALESCE($5,community.guidelines),
           category=COALESCE($6,community.category),
           school_name=COALESCE($7,community.school_name),
           avatar=COALESCE($8,community.avatar),
           banner_url=CASE WHEN $17::boolean IS TRUE THEN NULL WHEN $9 IS NOT NULL THEN $9 ELSE community.banner_url END,
           is_public=COALESCE($10,community.is_public),
           join_policy=COALESCE($11,community.join_policy),
           allow_member_cards=COALESCE($14,community.allow_member_cards),
           allow_member_all=COALESCE($15,community.allow_member_all)
         WHERE (community.slug=$12 OR community.id=$12) AND community.deleted_at IS NULL
           AND EXISTS (
             SELECT 1 FROM communities.memberships membership
             WHERE membership.community_id=community.id AND membership.user_id=$13 AND membership.role IN ('owner','admin')
           )
         RETURNING community.id,community.slug,community.name,community.blurb,community.description,
                   community.category,community.school_name,community.avatar,community.banner_url,
                   community.is_public,community.allow_member_cards,community.allow_member_all,community.join_policy,community.member_count,community.online_count`,
        [
          name, nextSlug, input.data.blurb, input.data.description, input.data.guidelines,
          input.data.category, input.data.schoolName, input.data.avatar, input.data.bannerUrl,
          input.data.isPublic, input.data.joinPolicy, slug, request.user?.id,
          input.data.allowMemberCards ?? null, input.data.allowMemberAll ?? null,
          input.data.removeBanner ?? null,
        ],
      );
      if (!result.rows[0]) throw new ApiException(404, "not_found", "Cluster not found or you cannot edit it");
      return communityDetailSchema.parse(
        await this.communityDetailById(String(result.rows[0].id), request.user?.id ?? ""),
      );
    } catch (error) {
      if (error instanceof ApiException) throw error;
      if (error && typeof error === "object" && "code" in error && error.code === "23505") {
        throw new ApiException(409, "already_exists", "A cluster with that name already exists");
      }
      throw error;
    }
  }

  @Post("communities/:slug/transfer")
  async transferCommunityOwnership(
    @Param("slug") slug: string,
    @Req() request: PlatformRequest,
    @Body() body: unknown,
  ) {
    const { userId } = transferCommunityOwnershipRequestSchema.parse(body);
    if (userId === request.user?.id) {
      throw new ApiException(400, "validation_failed", "Choose another cluster member", "userId");
    }
    await this.database.transaction(async client => {
      const community = await client.query<{ id: string }>(
        `SELECT community.id FROM communities.communities community
         JOIN communities.memberships actor ON actor.community_id=community.id
         WHERE (community.slug=$1 OR community.id=$1) AND community.deleted_at IS NULL
           AND actor.user_id=$2 AND actor.role='owner'
         FOR UPDATE OF community`,
        [slug, request.user?.id],
      );
      const communityId = community.rows[0]?.id;
      if (!communityId) throw new ApiException(404, "not_found", "Cluster not found or you are not the owner");
      const target = await client.query(
        "SELECT 1 FROM communities.memberships WHERE community_id=$1 AND user_id=$2 FOR UPDATE",
        [communityId, userId],
      );
      if (!target.rowCount) throw new ApiException(404, "not_found", "The new owner must already be a cluster member");
      await client.query(
        "UPDATE communities.memberships SET role='member' WHERE community_id=$1 AND user_id=$2",
        [communityId, request.user?.id],
      );
      await client.query(
        "UPDATE communities.memberships SET role='owner' WHERE community_id=$1 AND user_id=$2",
        [communityId, userId],
      );
      await client.query(
        `INSERT INTO moderation.community_audit_log
           (id,community_id,actor_id,action,target_kind,target_id,target_user_id)
         VALUES ($1,$2,$3,'ownership.transferred','user',$4,$4)`,
        [randomUUID(), communityId, request.user?.id, userId],
      );
    });
    return apiOkResponseSchema.parse({ ok: true });
  }

  @Delete("communities/:slug")
  async deleteCommunity(@Param("slug") slug: string, @Req() request: PlatformRequest) {
    await assertRecentAuthentication(this.database, request.user);
    await this.database.transaction(async client => {
      const community = await client.query<{ id: string }>(
        `UPDATE communities.communities community
         SET deleted_at=now()
         WHERE (community.slug=$1 OR community.id=$1) AND community.deleted_at IS NULL
           AND EXISTS (
             SELECT 1 FROM communities.memberships membership
             WHERE membership.community_id=community.id AND membership.user_id=$2 AND membership.role='owner'
           )
         RETURNING community.id`,
        [slug, request.user?.id],
      );
      const communityId = community.rows[0]?.id;
      if (!communityId) throw new ApiException(404, "not_found", "Cluster not found or you are not the owner");
      await client.query(
        `INSERT INTO moderation.community_audit_log
           (id,community_id,actor_id,action,target_kind,target_id)
         VALUES ($1,$2,$3,'community.deletion_requested','community',$2)`,
        [randomUUID(), communityId, request.user?.id],
      );
    });
    return deleteCommunityResponseSchema.parse({
      ok: true,
      scheduledFor: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    });
  }

  @Get("explore/communities")
  @Public()
  @OptionalAuth()
  async exploreCommunities(@Req() request: PlatformRequest, @Query() query: Record<string, string | undefined>) {
    const input = exploreQuerySchema.parse(query);
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT community.id,community.slug,community.name,community.blurb,
              community.description,community.guidelines,community.icon_version,community.join_policy,
              community.member_count,community.category,community.school_name,
              community.avatar,community.icon_url,community.icon_thumb_url,
              community.banner_url,community.is_public,
              membership.role
       FROM communities.communities community
       LEFT JOIN communities.memberships membership
         ON membership.community_id=community.id AND membership.user_id=$6
       WHERE community.is_public AND community.deleted_at IS NULL
         AND ($1::text IS NULL OR community.name ILIKE '%'||$1||'%' OR community.blurb ILIKE '%'||$1||'%')
         AND (
           $2::text IS NULL OR $2='All'
           OR ($2='My school' AND community.school_name=(
             SELECT profile.school_name FROM users.profiles profile WHERE profile.id=$6
           ))
           OR lower(community.category)=lower($2)
         )
         AND ($3::text IS NULL OR community.school_name=$3)
         AND NOT EXISTS (
           SELECT 1 FROM communities.member_restrictions restriction
           WHERE restriction.community_id=community.id AND restriction.user_id=$6
             AND restriction.restriction='banned'
             AND (restriction.expires_at IS NULL OR restriction.expires_at>now())
         )
         AND (
           $5::text IS NULL
           OR ($4='new' AND (community.created_at,community.id) < (
             SELECT previous.created_at,previous.id FROM communities.communities previous WHERE previous.id=$5
           ))
           OR ($4='top' AND (community.member_count,community.id) < (
             SELECT previous.member_count,previous.id FROM communities.communities previous WHERE previous.id=$5
           ))
         )
       ORDER BY CASE WHEN $4='new' THEN community.created_at END DESC,
                CASE WHEN $4='top' THEN community.member_count END DESC,
                community.id
       LIMIT $7`,
      [
        input.q || null,
        input.category && input.category !== "All" ? input.category : null,
        input.school || null,
        input.sort,
        input.cursor ?? null,
        request.user?.id ?? null,
        input.limit + 1,
      ],
    );
    const rows = result.rows.slice(0, input.limit);
    return {
      items: rows.map(row => {
        const iconVersion = Number(row.icon_version ?? 1);
        const withIconVersion = (url: unknown) =>
          typeof url === "string" ? `${url}${url.includes("?") ? "&" : "?"}v=${iconVersion}` : undefined;
        return {
        id: row.id,
        slug: row.slug,
        name: row.name,
        blurb: row.blurb,
        description: row.description ?? undefined,
        guidelines: row.guidelines ?? undefined,
        memberCount: Number(row.member_count),
        category: row.category ?? "Community",
        schoolName: row.school_name ?? undefined,
        avatar: row.avatar ?? undefined,
        iconUrl: withIconVersion(row.icon_url),
        iconThumbUrl: withIconVersion(row.icon_thumb_url),
        iconVersion,
        bannerUrl: row.banner_url ?? undefined,
        isPublic: row.is_public,
        allowMemberCards: (row as { allow_member_cards?: boolean }).allow_member_cards !== false,
        allowMemberAll: (row as { allow_member_all?: boolean }).allow_member_all !== false,
        relation: row.role ? "member" : "none",
      };
      }),
      nextCursor: result.rows.length > input.limit ? String(rows.at(-1)?.id) : null,
    };
  }

  @Post("communities/:slug/join")
  async join(@Param("slug") slug: string, @Req() request: PlatformRequest, @Body() body?: unknown) {
    await this.limit(request.user!.id, "community-join", 10);
    const acceptRulesVersion = body === undefined ? undefined : joinBodySchema.parse(body).acceptRulesVersion;
    const community = await this.database.pool.query<{ id: string; join_policy: string; is_public: boolean }>(
      "SELECT id,join_policy,is_public FROM communities.communities WHERE (slug=$1 OR id=$1) AND deleted_at IS NULL",
      [slug],
    );
    const row = community.rows[0];
    if (!row) throw new ApiException(404, "not_found", "Cluster not found");
    const restriction = await this.database.pool.query(
      `SELECT 1 FROM communities.member_restrictions
       WHERE community_id=$1 AND user_id=$2
         AND (restriction='banned' OR (restriction='timeout' AND expires_at>now()))
       LIMIT 1`,
      [row.id, request.user?.id],
    );
    if (restriction.rowCount) throw new ApiException(403, "community_restricted", "You cannot join this cluster");
    await this.assertRulesAgreement(row.id, request.user!.id, acceptRulesVersion);
    if (row.join_policy === "invite-only" || (!row.is_public && row.join_policy === "open")) {
      throw new ApiException(403, "invite_required", "An invite is required");
    }
    if (row.join_policy === "request") {
      await this.database.transaction(async client => {
        await client.query(
          `INSERT INTO communities.join_requests (id,community_id,user_id,status)
           VALUES ($1,$2,$3,'pending') ON CONFLICT (community_id,user_id,status) DO NOTHING`,
          [randomUUID(), row.id, request.user?.id],
        );
        await this.recordRulesAgreement(client, row.id, request.user!.id, acceptRulesVersion);
      });
      const countRow = await this.database.pool.query<{ member_count: number }>(
        "SELECT member_count FROM communities.communities WHERE id=$1",
        [row.id],
      );
      return { ok: true, membership: null, memberCount: countRow.rows[0]?.member_count ?? 0 };
    }
    let membership: { role: string; status: string } | null = null;
    let memberCount = 0;
    await this.database.transaction(async (client) => {
      const inserted = await client.query<{ role: string }>(
        `INSERT INTO communities.memberships (community_id,user_id,role)
         VALUES ($1,$2,'member') ON CONFLICT (community_id,user_id) DO NOTHING RETURNING role`,
        [row.id, request.user?.id],
      );
      if (inserted.rowCount) {
        membership = { role: "member", status: "active" };
      } else {
        const existing = await client.query<{ role: string }>(
          "SELECT role FROM communities.memberships WHERE community_id=$1 AND user_id=$2",
          [row.id, request.user?.id],
        );
        membership = { role: existing.rows[0]?.role ?? "member", status: "active" };
      }
      await client.query(
        "UPDATE communities.communities SET member_count=(SELECT count(*)::int FROM communities.memberships WHERE community_id=$1) WHERE id=$1",
        [row.id],
      );
      const countRow = await client.query<{ member_count: number }>(
        "SELECT member_count FROM communities.communities WHERE id=$1",
        [row.id],
      );
      memberCount = countRow.rows[0]?.member_count ?? 0;
      await this.recordRulesAgreement(client, row.id, request.user!.id, acceptRulesVersion);
    });
    return { ok: true, membership, memberCount };
  }

  /** A cluster can require members to accept its current rules before they join. */
  private async assertRulesAgreement(communityId: string, userId: string, acceptedVersion?: number): Promise<void> {
    const state = await this.database.pool.query<{ rules_required: boolean; rules_version: number; active_rules: string }>(
      `SELECT community.rules_required,community.rules_version,
              (SELECT count(*)::text FROM communities.rules rule
               WHERE rule.community_id=community.id AND rule.status='active') AS active_rules
       FROM communities.communities community WHERE community.id=$1`,
      [communityId],
    );
    const row = state.rows[0];
    if (!row?.rules_required || Number(row.active_rules) === 0) return;
    const version = Number(row.rules_version ?? 0);
    if (acceptedVersion === version) return;
    const acknowledgement = await this.database.pool.query<{ rules_version: number }>(
      "SELECT rules_version FROM communities.rule_acknowledgements WHERE community_id=$1 AND user_id=$2",
      [communityId, userId],
    );
    if (Number(acknowledgement.rows[0]?.rules_version ?? 0) >= version) return;
    throw new ApiException(403, "RULES_AGREEMENT_REQUIRED", "Accept the cluster rules to join", null, undefined, { rulesVersion: version });
  }

  private async recordRulesAgreement(
    client: { query: (text: string, values?: unknown[]) => Promise<unknown> },
    communityId: string,
    userId: string,
    acceptedVersion?: number,
  ): Promise<void> {
    if (acceptedVersion === undefined) return;
    const state = await this.database.pool.query<{ rules_version: number }>(
      "SELECT rules_version FROM communities.communities WHERE id=$1",
      [communityId],
    );
    if (acceptedVersion !== Number(state.rows[0]?.rules_version ?? 0)) {
      throw new ApiException(409, "rules_version_changed", "The rules changed. Reload them and accept again.");
    }
    await client.query(
      `INSERT INTO communities.rule_acknowledgements (community_id,user_id,rules_version)
       VALUES ($1,$2,$3) ON CONFLICT (community_id,user_id) DO UPDATE
       SET rules_version=EXCLUDED.rules_version,acknowledged_at=now()`,
      [communityId, userId, acceptedVersion],
    );
  }

  @Delete("communities/:slug/membership")
  async leave(@Param("slug") slug: string, @Req() request: PlatformRequest) {
    await this.database.transaction(async (client) => {
      const community = await client.query<{ id: string }>(
        "SELECT id FROM communities.communities WHERE (slug=$1 OR id=$1)",
        [slug],
      );
      const row = community.rows[0];
      if (!row) throw new ApiException(404, "not_found", "Cluster not found");
      const membership = await client.query<{ role: string }>(
        "SELECT role FROM communities.memberships WHERE community_id=$1 AND user_id=$2",
        [row.id, request.user?.id],
      );
      if (membership.rows[0]?.role === "owner") throw new ApiException(409, "conflict", "The owner must transfer ownership first");
      const deleted = await client.query(
        "DELETE FROM communities.memberships WHERE community_id=$1 AND user_id=$2 RETURNING 1",
        [row.id, request.user?.id],
      );
      if (deleted.rowCount) await client.query(
        "UPDATE communities.communities SET member_count=GREATEST(member_count-1,0) WHERE id=$1",
        [row.id],
      );
    });
    return { ok: true };
  }

  @Delete("communities/:slug/join-request")
  async cancelJoinRequest(@Param("slug") slug: string, @Req() request: PlatformRequest) {
    const result = await this.database.pool.query(
      `DELETE FROM communities.join_requests request
       USING communities.communities community
       WHERE request.community_id=community.id AND (community.slug=$1 OR community.id=$1)
         AND request.user_id=$2 AND request.status='pending'
       RETURNING request.id`,
      [slug, request.user?.id],
    );
    if (!result.rowCount) throw new ApiException(404, "not_found", "Pending join request not found");
    return { ok: true };
  }

  @Get("communities/:slug/join-requests")
  async listJoinRequests(@Param("slug") slug: string, @Req() request: PlatformRequest) {
    const community = await this.database.pool.query<{ id: string; role: string }>(
      `SELECT community.id,membership.role
       FROM communities.communities community
       JOIN communities.memberships membership ON membership.community_id=community.id
       WHERE (community.slug=$1 OR community.id=$1) AND community.deleted_at IS NULL
         AND membership.user_id=$2`,
      [slug, request.user?.id],
    );
    if (!community.rows[0]) throw new ApiException(404, "not_found", "Cluster not found");
    if (!["owner", "admin"].includes(community.rows[0].role)) {
      throw new ApiException(403, "community_forbidden", "Admin access is required");
    }
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT request.id,request.user_id,profile.username,profile.avatar_id,profile.school_name,request.created_at
       FROM communities.join_requests request
       JOIN users.profiles profile ON profile.id=request.user_id
       WHERE request.community_id=$1 AND request.status='pending' AND profile.deleted_at IS NULL
       ORDER BY request.created_at,request.id
       LIMIT 100`,
      [community.rows[0].id],
    );
    return { items: result.rows };
  }

  @Post("communities/:slug/join-requests/:id/decision")
  async decideJoinRequest(
    @Param("slug") slug: string,
    @Param("id") requestId: string,
    @Req() request: PlatformRequest,
    @Body() body: unknown,
  ) {
    const { approve } = joinRequestDecisionSchema.parse(body);
    await this.database.transaction(async client => {
      const community = await client.query<{ id: string; role: string }>(
        `SELECT community.id,membership.role
         FROM communities.communities community
         JOIN communities.memberships membership ON membership.community_id=community.id
         WHERE (community.slug=$1 OR community.id=$1) AND community.deleted_at IS NULL
           AND membership.user_id=$2
         FOR UPDATE OF community,membership`,
        [slug, request.user?.id],
      );
      const row = community.rows[0];
      if (!row) throw new ApiException(404, "not_found", "Cluster not found");
      if (!["owner", "admin"].includes(row.role)) {
        throw new ApiException(403, "community_forbidden", "Admin access is required");
      }
      const joinRequest = await client.query<{ user_id: string }>(
        `SELECT user_id FROM communities.join_requests
         WHERE id=$1 AND community_id=$2 AND status='pending'
         FOR UPDATE`,
        [requestId, row.id],
      );
      const pending = joinRequest.rows[0];
      if (!pending) throw new ApiException(404, "not_found", "Pending join request not found");
      if (approve) {
        const restriction = await client.query(
          `SELECT 1 FROM communities.member_restrictions
           WHERE community_id=$1 AND user_id=$2
             AND (restriction='banned' OR (restriction='timeout' AND expires_at>now()))
           LIMIT 1`,
          [row.id, pending.user_id],
        );
        if (restriction.rowCount) throw new ApiException(403, "community_restricted", "This user cannot join the cluster");
        const inserted = await client.query(
          `INSERT INTO communities.memberships (community_id,user_id,role)
           VALUES ($1,$2,'member') ON CONFLICT DO NOTHING RETURNING 1`,
          [row.id, pending.user_id],
        );
        if (inserted.rowCount) {
          await client.query("UPDATE communities.communities SET member_count=member_count+1 WHERE id=$1", [row.id]);
        }
      }
      await client.query(
        "UPDATE communities.join_requests SET status=$1 WHERE id=$2",
        [approve ? "approved" : "rejected", requestId],
      );
      await client.query(
        `INSERT INTO moderation.community_audit_log
           (id,community_id,actor_id,action,target_kind,target_id,target_user_id)
         VALUES ($1,$2,$3,$4,'user',$5,$5)`,
        [randomUUID(), row.id, request.user?.id, approve ? "join_request.approved" : "join_request.rejected", pending.user_id],
      );
    });
    return { ok: true };
  }

  @Get("communities/:slug/invites")
  async listInvites(@Param("slug") slug: string, @Req() request: PlatformRequest) {
    const community = await this.database.pool.query<{ id: string; role: string }>(
      `SELECT community.id,membership.role
       FROM communities.communities community
       JOIN communities.memberships membership ON membership.community_id=community.id
       WHERE (community.slug=$1 OR community.id=$1) AND community.deleted_at IS NULL
         AND membership.user_id=$2`,
      [slug, request.user?.id],
    );
    if (!community.rows[0]) throw new ApiException(404, "not_found", "Cluster not found");
    if (!["owner", "admin"].includes(community.rows[0].role)) {
      throw new ApiException(403, "community_forbidden", "Admin access is required");
    }
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT id,max_uses,uses,expires_at,created_at
       FROM communities.invites
       WHERE community_id=$1 AND revoked_at IS NULL AND expires_at>now()
         AND (max_uses IS NULL OR uses<max_uses)
       ORDER BY created_at DESC
       LIMIT 100`,
      [community.rows[0].id],
    );
    return communityInviteListSchema.parse({
      items: result.rows.map(row => ({
        id: row.id,
        maxUses: row.max_uses === null ? null : Number(row.max_uses),
        uses: Number(row.uses),
        expiresAt: row.expires_at instanceof Date ? row.expires_at.toISOString() : String(row.expires_at),
        createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
      })),
    });
  }

  @Post("communities/:slug/invites")
  async createInvite(@Param("slug") slug: string, @Req() request: PlatformRequest, @Body() body: unknown) {
    const input = createCommunityInviteRequestSchema.parse(body ?? {});
    const community = await this.database.pool.query<{ id: string; role: string }>(
      `SELECT community.id,membership.role
       FROM communities.communities community
       JOIN communities.memberships membership ON membership.community_id=community.id
       WHERE (community.slug=$1 OR community.id=$1) AND community.deleted_at IS NULL
         AND membership.user_id=$2`,
      [slug, request.user?.id],
    );
    if (!community.rows[0]) throw new ApiException(404, "not_found", "Cluster not found");
    if (!["owner", "admin"].includes(community.rows[0].role)) {
      throw new ApiException(403, "community_forbidden", "Admin access is required");
    }
    const code = randomBytes(32).toString("base64url");
    const id = randomUUID();
    const expiresAt = new Date(Date.now() + input.expiresIn * 1000).toISOString();
    await this.database.transaction(async client => {
      await client.query(
        "UPDATE communities.invites SET revoked_at=now() WHERE community_id=$1 AND revoked_at IS NULL",
        [community.rows[0].id],
      );
      await client.query(
        `INSERT INTO communities.invites (id,community_id,code_hash,created_by,max_uses,expires_at)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [id, community.rows[0].id, inviteCodeHash(code), request.user?.id, input.maxUses ?? null, expiresAt],
      );
      await client.query(
        `INSERT INTO moderation.community_audit_log
           (id,community_id,actor_id,action,target_kind,target_id,metadata)
         VALUES ($1,$2,$3,'invite.created','invite',$4,$5::jsonb)`,
        [randomUUID(), community.rows[0].id, request.user?.id, id, JSON.stringify({ maxUses: input.maxUses ?? null, expiresAt })],
      );
    });
    return communityInviteCreateResponseSchema.parse({ id, code, expiresAt, maxUses: input.maxUses ?? null });
  }

  @Delete("communities/:slug/invites/:code")
  async revokeInvite(@Param("slug") slug: string, @Param("code") code: string, @Req() request: PlatformRequest) {
    const actor = await this.database.pool.query<{ id: string; role: string }>(
      `SELECT community.id,membership.role
       FROM communities.communities community
       JOIN communities.memberships membership ON membership.community_id=community.id
       WHERE (community.slug=$1 OR community.id=$1) AND community.deleted_at IS NULL
         AND membership.user_id=$2`,
      [slug, request.user?.id],
    );
    if (!actor.rows[0]) throw new ApiException(404, "not_found", "Cluster not found");
    if (!["owner", "admin"].includes(actor.rows[0].role)) {
      throw new ApiException(403, "community_forbidden", "Admin access is required");
    }
    await this.database.transaction(async client => {
      const revoked = await client.query<{ id: string }>(
        `UPDATE communities.invites SET revoked_at=now()
         WHERE community_id=$1 AND revoked_at IS NULL AND (id=$2 OR code_hash=$3)
         RETURNING id`,
        [actor.rows[0].id, code, inviteCodeHash(code)],
      );
      if (!revoked.rows[0]) throw new ApiException(404, "not_found", "Active invite not found");
      await client.query(
        `INSERT INTO moderation.community_audit_log
           (id,community_id,actor_id,action,target_kind,target_id)
         VALUES ($1,$2,$3,'invite.revoked','invite',$4)`,
        [randomUUID(), actor.rows[0].id, request.user?.id, revoked.rows[0].id],
      );
    });
    return apiOkResponseSchema.parse({ ok: true });
  }

  @Get("invites/:code")
  @Public()
  async previewInvite(@Param("code") code: string, @Req() request: PlatformRequest) {
    const ipKey = createHash("sha256").update(request.ip || "unknown").digest("hex");
    await this.limit(ipKey, "invite-preview", 60);
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT invite.id,community.id AS community_id,community.slug,community.name,
              community.avatar,community.member_count,invite.expires_at
       FROM communities.invites invite
       JOIN communities.communities community ON community.id=invite.community_id
       WHERE invite.code_hash=$1 AND invite.revoked_at IS NULL AND invite.expires_at>now()
         AND (invite.max_uses IS NULL OR invite.uses<invite.max_uses)
         AND community.deleted_at IS NULL`,
      [inviteCodeHash(code)],
    );
    const invite = result.rows[0];
    if (!invite) throw new ApiException(404, "not_found", "Invite not found or expired");
    return communityInvitePreviewSchema.parse({
      id: invite.id,
      community: {
        id: invite.community_id,
        slug: invite.slug,
        name: invite.name,
        avatar: invite.avatar,
        memberCount: Number(invite.member_count),
      },
      expiresAt: invite.expires_at instanceof Date ? invite.expires_at.toISOString() : String(invite.expires_at),
    });
  }

  @Post("invites/:code/accept")
  async acceptInvite(@Param("code") code: string, @Req() request: PlatformRequest, @Body() body?: unknown) {
    await this.limit(request.user!.id, "invite-accept", 10);
    const userId = request.user?.id;
    if (!userId) throw new ApiException(401, "unauthenticated", "Sign in to continue");
    const acceptRulesVersion = body === undefined ? undefined : joinBodySchema.parse(body).acceptRulesVersion;
    await this.database.transaction(async client => {
      const result = await client.query<{ id: string; community_id: string }>(
        `SELECT invite.id,invite.community_id
         FROM communities.invites invite
         JOIN communities.communities community ON community.id=invite.community_id
         WHERE invite.code_hash=$1 AND invite.revoked_at IS NULL AND invite.expires_at>now()
           AND (invite.max_uses IS NULL OR invite.uses<invite.max_uses)
           AND community.deleted_at IS NULL
         FOR UPDATE OF invite`,
        [inviteCodeHash(code)],
      );
      const invite = result.rows[0];
      if (!invite) throw new ApiException(404, "not_found", "Invite not found or expired");
      await this.assertRulesAgreement(invite.community_id, userId, acceptRulesVersion);
      const restriction = await client.query(
        `SELECT 1 FROM communities.member_restrictions
         WHERE community_id=$1 AND user_id=$2
           AND (restriction='banned' OR (restriction='timeout' AND expires_at>now()))
         LIMIT 1`,
        [invite.community_id, userId],
      );
      if (restriction.rowCount) throw new ApiException(403, "community_restricted", "You cannot join this cluster");
      const inserted = await client.query(
        `INSERT INTO communities.memberships (community_id,user_id,role)
         VALUES ($1,$2,'member') ON CONFLICT DO NOTHING RETURNING 1`,
        [invite.community_id, userId],
      );
      if (inserted.rowCount) {
        await client.query("UPDATE communities.communities SET member_count=member_count+1 WHERE id=$1", [invite.community_id]);
        await client.query("UPDATE communities.invites SET uses=uses+1 WHERE id=$1", [invite.id]);
        await this.recordRulesAgreement(client, invite.community_id, userId, acceptRulesVersion);
        await client.query(
          "DELETE FROM communities.join_requests WHERE community_id=$1 AND user_id=$2 AND status='pending'",
          [invite.community_id, userId],
        );
        await client.query(
          `INSERT INTO moderation.community_audit_log
             (id,community_id,actor_id,action,target_kind,target_id,target_user_id)
           VALUES ($1,$2,$3,'invite.accepted','user',$3,$3)`,
          [randomUUID(), invite.community_id, userId],
        );
      }
    });
    return apiOkResponseSchema.parse({ ok: true });
  }

  @Get("me/communities")
  async myCommunities(@Req() request: PlatformRequest) {
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT c.id,c.slug,c.name,c.blurb,c.description,c.guidelines,c.member_count,c.category,c.school_name,c.avatar,
              c.icon_url,c.icon_thumb_url,c.icon_version,c.banner_url,c.is_public,c.allow_member_cards,c.allow_member_all,c.join_policy,m.role,
              COALESCE(pref.notify_all, true) AS notify_all
       FROM communities.memberships m
       JOIN communities.communities c ON c.id=m.community_id
       LEFT JOIN notifications.cluster_all_preferences pref ON pref.community_id=c.id AND pref.user_id=m.user_id
       WHERE m.user_id=$1 AND c.deleted_at IS NULL
       ORDER BY c.created_at`,
      [request.user?.id],
    );
    return result.rows.map((row) => {
      const iconVersion = Number(row.icon_version ?? 1);
      const withIconVersion = (url: unknown) =>
        typeof url === "string" ? `${url}${url.includes("?") ? "&" : "?"}v=${iconVersion}` : undefined;
      return communitySchema.parse({
        id: row.id,
        slug: row.slug,
        name: row.name,
        blurb: row.blurb,
        description: row.description ?? undefined,
        guidelines: row.guidelines ?? undefined,
        memberCount: Number(row.member_count ?? 0),
        category: row.category ?? "Community",
        schoolName: row.school_name ?? undefined,
        avatar: row.avatar ?? undefined,
        iconUrl: withIconVersion(row.icon_url),
        iconThumbUrl: withIconVersion(row.icon_thumb_url),
        iconVersion,
        bannerUrl: row.banner_url ?? undefined,
        isPublic: row.is_public !== false,
        allowMemberCards: (row as { allow_member_cards?: boolean }).allow_member_cards !== false,
        allowMemberAll: (row as { allow_member_all?: boolean }).allow_member_all !== false,
        notifyAll: (row as { notify_all?: boolean }).notify_all !== false,
        joinPolicy: row.join_policy,
        role: row.role,
        joined: true,
      });
    });
  }

  @Get("communities/:slug/members")
  async communityMembers(
    @Param("slug") slug: string,
    @Req() request: PlatformRequest,
    @Query("q") query?: string,
    @Query("role") role?: string,
    @Query("cursor") cursor?: string,
  ) {
    const community = await this.database.pool.query<{ id: string }>(
      `SELECT c.id FROM communities.communities c
       JOIN communities.memberships mine ON mine.community_id=c.id AND mine.user_id=$2
       WHERE (c.slug=$1 OR c.id=$1) AND c.deleted_at IS NULL`,
      [slug, request.user?.id],
    );
    if (!community.rows[0]) throw new ApiException(404, "not_found", "Cluster not found");
    const requestedRole = role ? communityRoleSchema.safeParse(role) : undefined;
    if (requestedRole && !requestedRole.success) throw new ApiException(400, "validation_failed", "Invalid member role", "role");
    const members = await this.database.pool.query<{
      id: string; username: string; avatar_id: string | null; school_name: string | null; role: "owner" | "admin" | "member";
    }>(
      `SELECT profile.id,profile.username,profile.avatar_id,profile.school_name,membership.role
       FROM communities.memberships membership
       JOIN users.profiles profile ON profile.id=membership.user_id
       WHERE membership.community_id=$1 AND profile.deleted_at IS NULL
         AND ($2::text IS NULL OR profile.username ILIKE '%'||$2||'%')
         AND ($3::text IS NULL OR membership.role=$3)
         AND ($4::text IS NULL OR profile.username>$4)
       ORDER BY profile.username
       LIMIT 101`,
      [community.rows[0].id, query?.trim() || null, requestedRole?.success ? requestedRole.data : null, cursor || null],
    );
    const rows = members.rows.slice(0, 100);
    const ranks = await this.publicRanks.load(rows.map(member => member.id));
    const effectivePresence = await this.presence?.effectiveFor(
      request.user?.id,
      rows.map(member => member.id),
    );
    const people = rows.map(member => ({
      id: member.id,
      username: member.username,
      rank: ranks.get(member.id) ?? "nobis",
      avatar: avatarReferenceForId(member.avatar_id),
      schoolName: member.school_name ?? undefined,
      role: member.role,
      ...(effectivePresence?.[member.id] ? { presence: effectivePresence[member.id] } : {}),
    }));
    const visiblePeople = this.presence
      ? people.filter(member => member.role !== "member" || effectivePresence?.[member.id] !== undefined)
      : people;
    return communityMembersSchema.parse({
      owners: visiblePeople.filter(member => member.role === "owner"),
      admins: visiblePeople.filter(member => member.role === "admin"),
      online: visiblePeople.filter(member => member.role === "member" && member.presence === "online"),
      offline: visiblePeople.filter(member => member.role === "member" && member.presence === "offline"),
      page: { next: members.rows.length > 100 ? members.rows[99].username : null, prev: null },
    });
  }

  @Patch("communities/:slug/members/:userId")
  async updateCommunityMember(
    @Param("slug") slug: string,
    @Param("userId") userId: string,
    @Req() request: PlatformRequest,
    @Body() body: unknown,
  ) {
    const { role } = updateCommunityMemberRequestSchema.parse(body);
    const result = await this.database.pool.query(
      `UPDATE communities.memberships target SET role=$1
       FROM communities.communities community
       WHERE target.community_id=community.id AND (community.slug=$2 OR community.id=$2)
         AND community.deleted_at IS NULL AND target.user_id=$3
       AND target.role<>'owner'
         AND EXISTS (
           SELECT 1 FROM communities.memberships actor
           WHERE actor.community_id=community.id AND actor.user_id=$4 AND actor.role='owner'
         )
       RETURNING target.user_id`,
      [role, slug, userId, request.user?.id],
    );
    if (!result.rowCount) throw new ApiException(404, "not_found", "Member not found or you cannot manage this cluster");
    return apiOkResponseSchema.parse({ ok: true });
  }

  @Delete("communities/:slug/members/:userId")
  async removeCommunityMember(
    @Param("slug") slug: string,
    @Param("userId") userId: string,
    @Req() request: PlatformRequest,
  ) {
    if (userId === request.user?.id) throw new ApiException(409, "conflict", "Use the leave action to remove yourself");
    await this.database.transaction(async client => {
      const membership = await client.query<{ target_role: string; actor_role: string }>(
        `SELECT target.role AS target_role,actor.role AS actor_role
         FROM communities.communities community
         JOIN communities.memberships target ON target.community_id=community.id AND target.user_id=$2
         JOIN communities.memberships actor ON actor.community_id=community.id AND actor.user_id=$3
         WHERE (community.slug=$1 OR community.id=$1) AND community.deleted_at IS NULL
         FOR UPDATE OF target,actor`,
        [slug, userId, request.user?.id],
      );
      const row = membership.rows[0];
      if (!row) throw new ApiException(404, "not_found", "Member not found");
      if (
        (row.actor_role !== "owner" && row.actor_role !== "admin") ||
        row.target_role === "owner" ||
        (row.actor_role === "admin" && row.target_role !== "member")
      ) {
        throw new ApiException(403, "community_forbidden", "You cannot remove this member");
      }
      const removed = await client.query(
        "DELETE FROM communities.memberships WHERE community_id=(SELECT id FROM communities.communities WHERE slug=$1 OR id=$1) AND user_id=$2 RETURNING 1",
        [slug, userId],
      );
      if (removed.rowCount) {
        await client.query(
          "UPDATE communities.communities SET member_count=GREATEST(member_count-1,0) WHERE slug=$1 OR id=$1",
          [slug],
        );
      }
    });
    return apiOkResponseSchema.parse({ ok: true });
  }

  @Get("communities/:slug/assets")
  async assets(@Param("slug") slug: string, @Req() request: PlatformRequest) {
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT asset.*, membership.role
       FROM assets.assets asset
       JOIN communities.communities community ON community.id=asset.community_id
       LEFT JOIN communities.memberships membership
         ON membership.community_id=community.id AND membership.user_id=$2
       WHERE (community.slug=$1 OR community.id=$1) AND asset.deleted_at IS NULL
         AND (community.is_public OR membership.role IS NOT NULL)
         AND (asset.is_public OR membership.role IS NOT NULL)
         AND (
           (membership.role IS NOT NULL AND membership.role=ANY(asset.can_read_roles))
           OR (membership.role IS NULL AND community.is_public AND asset.is_public AND 'member'=ANY(asset.can_read_roles))
         )
       ORDER BY asset.sort_order,asset.name`,
      [slug, request.user?.id ?? ""],
    );
    const visible = result.rows.filter(row =>
      row.hidden_from_members !== true ||
      row.role === "owner" ||
      row.role === "admin",
    );
    const groups = ASSET_CATEGORY_ORDER.map((category: string) => ({
      category,
      assets: visible.filter((row) => row.category === category),
    })).filter((group: { category: string; assets: typeof visible }) => group.assets.length > 0);
    return groups;
  }

  @Put("communities/:slug/assets/order")
  async reorderAssets(@Param("slug") slug: string, @Req() request: PlatformRequest, @Body() body: unknown) {
    const { assetIds } = assetOrderSchema.parse(body);
    await this.database.transaction(async client => {
      const community = await client.query<{ id: string }>(
        `SELECT community.id FROM communities.communities community
         JOIN communities.memberships membership ON membership.community_id=community.id
         WHERE (community.slug=$1 OR community.id=$1) AND community.deleted_at IS NULL
           AND membership.user_id=$2 AND membership.role IN ('owner','admin')
         FOR UPDATE OF community`,
        [slug, request.user?.id],
      );
      const communityId = community.rows[0]?.id;
      if (!communityId) throw new ApiException(403, "community_forbidden", "Only owners and admins can reorder assets");
      const current = await client.query<{ id: string; is_default: boolean; sort_order: number }>(
        "SELECT id,is_default,sort_order FROM assets.assets WHERE community_id=$1 AND deleted_at IS NULL ORDER BY sort_order,id",
        [communityId],
      );
      const currentIds = new Set(current.rows.map(asset => asset.id));
      const requestedIds = new Set(assetIds);
      if (
        requestedIds.size !== assetIds.length ||
        currentIds.size !== assetIds.length ||
        assetIds.some(id => !currentIds.has(id))
      ) {
        throw new ApiException(400, "validation_failed", "Asset order must include each cluster asset exactly once", "assetIds");
      }
      const defaultIds = current.rows.filter(asset => asset.is_default).map(asset => asset.id);
      if (assetIds.filter(id => defaultIds.includes(id)).join("\0") !== defaultIds.join("\0")) {
        throw new ApiException(400, "validation_failed", "Default assets cannot be reordered", "assetIds");
      }
      for (const [order, assetId] of assetIds.entries()) {
        await client.query("UPDATE assets.assets SET sort_order=$1 WHERE id=$2 AND community_id=$3", [order, assetId, communityId]);
      }
    });
    return this.assets(slug, request);
  }

  @Patch("assets/:id/permissions")
  async updateAssetPermissions(@Param("id") id: string, @Req() request: PlatformRequest, @Body() body: unknown) {
    const input = updateAssetPermissionsRequestSchema.safeParse(body);
    if (!input.success) {
      const issue = input.error.issues[0];
      throw new ApiException(400, "validation_failed", issue?.message ?? "Invalid permissions", issue?.path.join(".") || null);
    }
    const result = await this.database.pool.query<Record<string, unknown>>(
      `UPDATE assets.assets asset
       SET can_read_roles=$1,can_post_roles=$2,can_pin_roles=$3
       WHERE asset.id=$4 AND asset.deleted_at IS NULL
         AND EXISTS (
           SELECT 1 FROM communities.memberships membership
           WHERE membership.community_id=asset.community_id
             AND membership.user_id=$5 AND membership.role IN ('owner','admin')
         )
       RETURNING asset.*`,
      [input.data.permissions.canRead, input.data.permissions.canPost, input.data.permissions.canPin, id, request.user?.id],
    );
    if (!result.rows[0]) throw new ApiException(404, "not_found", "Asset not found or you cannot manage its permissions");
    const row = result.rows[0];
    return assetSchema.parse({
      id: row.id,
      communityId: row.community_id,
      name: row.name,
      slug: row.slug,
      description: row.description ?? undefined,
      kind: row.kind,
      category: row.category,
      permissions: {
        canRead: row.can_read_roles,
        canPost: row.can_post_roles,
        canPin: row.can_pin_roles,
      },
      isDefault: row.is_default,
      catalogKey: row.catalog_key,
      order: row.sort_order,
      hiddenFromMembers: row.hidden_from_members,
      icon: effectiveAssetIcon({ icon: row.icon as string | null, catalogKey: row.catalog_key as string | undefined, slug: row.slug as string }),
    });
  }

  @Patch("assets/:id")
  async updateCommunityAsset(@Param("id") id: string, @Req() request: PlatformRequest, @Body() body: unknown) {
    const input = updateCommunityAssetRequestSchema.safeParse(body);
    if (!input.success) {
      const issue = input.error.issues[0];
      throw new ApiException(400, "validation_failed", issue?.message ?? "Invalid asset", issue?.path.join(".") || null);
    }
    const result = await this.database.transaction(async client => {
      const current = await client.query<{ community_id: string; is_default: boolean }>(
        `SELECT asset.community_id,asset.is_default
         FROM assets.assets asset
         JOIN communities.memberships membership
           ON membership.community_id=asset.community_id AND membership.user_id=$2
         WHERE asset.id=$1 AND asset.deleted_at IS NULL
           AND membership.role IN ('owner','admin')
         FOR UPDATE OF asset`,
        [id, request.user?.id],
      );
      const row = current.rows[0];
      if (!row) throw new ApiException(404, "not_found", "Asset not found or you cannot manage it");
      if (row.is_default && input.data.name) {
        throw new ApiException(409, "asset_protected", "Default assets cannot be renamed");
      }
      const updated = await client.query<Record<string, unknown>>(
        `UPDATE assets.assets asset SET
           name=COALESCE($1,asset.name),
           slug=COALESCE($2,asset.slug),
           can_read_roles=COALESCE($3,asset.can_read_roles),
           can_post_roles=COALESCE($4,asset.can_post_roles),
           can_pin_roles=COALESCE($5,asset.can_pin_roles),
           icon=CASE WHEN $7 THEN $8 ELSE asset.icon END
         WHERE asset.id=$6
         RETURNING asset.*`,
        [
          input.data.name,
          input.data.name,
          input.data.permissions?.canRead,
          input.data.permissions?.canPost,
          input.data.permissions?.canPin,
          id,
          'icon' in input.data && input.data.icon !== undefined,
          input.data.icon ?? null,
        ],
      );
      return updated.rows[0];
    });
    const row = result;
    return assetSchema.parse({
      id: row.id,
      communityId: row.community_id,
      name: row.name,
      slug: row.slug,
      description: row.description ?? undefined,
      kind: row.kind,
      category: row.category,
      permissions: {
        canRead: row.can_read_roles,
        canPost: row.can_post_roles,
        canPin: row.can_pin_roles,
      },
      isDefault: row.is_default,
      catalogKey: row.catalog_key,
      order: row.sort_order,
      hiddenFromMembers: row.hidden_from_members,
      icon: effectiveAssetIcon({ icon: row.icon as string | null, catalogKey: row.catalog_key as string | undefined, slug: row.slug as string }),
    });
  }

  @Post("communities/:slug/assets")
  async addAsset(@Param("slug") slug: string, @Req() request: PlatformRequest, @Body() body: unknown) {
    await this.limit(request.user!.id, "asset-create", 20);
    const parsedRequest = addCommunityAssetRequestSchema.safeParse(body);
    if (!parsedRequest.success) {
      const issue = parsedRequest.error.issues[0];
      throw new ApiException(400, "validation_failed", issue?.message ?? "Invalid asset", issue?.path.join(".") || null);
    }
    const catalogKey = "catalogKey" in parsedRequest.data ? parsedRequest.data.catalogKey : null;
    const entry = catalogKey !== null
      ? [...DEFAULT_ASSETS, ...ASSET_CATALOG].find(item => item.key === catalogKey)
      : undefined;
    if (catalogKey !== null && !entry) {
      throw new ApiException(400, "asset_not_in_catalog", "Asset is not in the fixed catalog");
    }
    if (entry?.isDefault) throw new ApiException(409, "asset_protected", "Default assets already exist");

    return this.database.transaction(async client => {
      const community = await client.query<{ id: string; role: string }>(
        `SELECT community.id,membership.role FROM communities.communities community
         JOIN communities.memberships membership ON membership.community_id=community.id
         WHERE (community.slug=$1 OR community.id=$1) AND community.deleted_at IS NULL
           AND membership.user_id=$2 AND membership.role IN ('owner','admin')
         FOR UPDATE OF community`,
        [slug, request.user?.id],
      );
      const communityId = community.rows[0]?.id;
      if (!communityId) throw new ApiException(403, "community_forbidden", "Only owners and admins can add assets");
      const custom = "catalogKey" in parsedRequest.data ? null : parsedRequest.data;
      if (custom) {
        const count = await client.query<{ count: string }>(
          "SELECT COUNT(*)::text AS count FROM assets.assets WHERE community_id=$1 AND is_default=false AND deleted_at IS NULL",
          [communityId],
        );
        if (Number(count.rows[0]?.count ?? 0) >= 20) {
          throw new ApiException(409, "asset_limit_reached", "A cluster can have at most 20 custom assets");
        }
      }
      const id = randomUUID();
      const name = custom?.name ?? entry!.name;
      const slugKey = custom?.name ?? entry!.key;
      const catalogKey = custom ? `custom:${custom.name}` : entry!.key;
      const kind = custom?.kind ?? entry!.kind;
      const category = custom?.category ?? entry!.category;
      const permissions = custom?.permissions ?? entry!.permissions;
      const maxOrder = await client.query<{ max_order: number | null }>(
        "SELECT MAX(sort_order) AS max_order FROM assets.assets WHERE community_id=$1 AND deleted_at IS NULL",
        [communityId],
      );
      const inserted = await client.query<Record<string, unknown>>(
        `INSERT INTO assets.assets (
          id,community_id,catalog_key,name,slug,kind,category,description,is_default,
          hidden_from_members,can_read_roles,can_post_roles,can_pin_roles,is_public,sort_order,icon
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,false,$9,$10,$11,$12,true,$13,$14)
        RETURNING *`,
        [
          id, communityId, catalogKey, name, slugKey, kind, category, custom?.description ?? entry?.description ?? null,
          entry?.hiddenFromMembers ?? false, permissions.canRead, permissions.canPost,
          permissions.canPin, Number(maxOrder.rows[0]?.max_order ?? -1) + 1,
          (custom && 'icon' in custom ? custom.icon ?? null : null),
        ],
      );
      const row = inserted.rows[0];
      return assetSchema.parse({
        id: row.id,
        communityId: row.community_id,
        name: row.name,
        slug: row.slug,
        description: row.description ?? undefined,
        kind: row.kind,
        category: row.category,
        permissions: {
          canRead: row.can_read_roles,
          canPost: row.can_post_roles,
          canPin: row.can_pin_roles,
        },
        isDefault: row.is_default,
        catalogKey: row.catalog_key,
        order: row.sort_order,
        hiddenFromMembers: row.hidden_from_members,
      icon: effectiveAssetIcon({ icon: row.icon as string | null, catalogKey: row.catalog_key as string | undefined, slug: row.slug as string }),
      });
    });
  }

  @Get("communities/:slug/assets/:key")
  async resolveAsset(@Param("slug") slug: string, @Param("key") key: string, @Req() request: PlatformRequest) {
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT asset.*,membership.role
       FROM assets.assets asset
       JOIN communities.communities community ON community.id=asset.community_id
       LEFT JOIN communities.memberships membership ON membership.community_id=community.id AND membership.user_id=$3
       WHERE (community.slug=$1 OR community.id=$1) AND asset.slug=$2 AND asset.deleted_at IS NULL
         AND (community.is_public OR membership.role IS NOT NULL)
         AND (asset.is_public OR membership.role IS NOT NULL)
         AND (
           (membership.role IS NOT NULL AND membership.role=ANY(asset.can_read_roles))
           OR (membership.role IS NULL AND community.is_public AND asset.is_public AND 'member'=ANY(asset.can_read_roles))
         )`,
      [slug, key, request.user?.id ?? ""],
    );
    if (!result.rows[0]) throw new ApiException(404, "not_found", "Asset not found");
    const row = result.rows[0];
    if (row.hidden_from_members && row.role !== "owner" && row.role !== "admin") throw new ApiException(404, "not_found", "Asset not found");
    return row;
  }

  @Delete("assets/:id")
  async deleteAsset(@Param("id") id: string, @Req() request: PlatformRequest) {
    const asset = await this.database.pool.query<{ is_default: boolean; community_id: string; role: string }>(
      `SELECT asset.is_default,asset.community_id,membership.role
       FROM assets.assets asset
       JOIN communities.memberships membership ON membership.community_id=asset.community_id AND membership.user_id=$2
       WHERE asset.id=$1`,
      [id, request.user?.id],
    );
    const row = asset.rows[0];
    if (!row) throw new ApiException(404, "not_found", "Asset not found");
    if (row.is_default) throw new ApiException(409, "asset_protected", "Default assets cannot be deleted");
    if (!["owner", "admin"].includes(row.role)) throw new ApiException(403, "community_forbidden", "Only owners and admins can delete assets");
    await this.database.pool.query("UPDATE assets.assets SET deleted_at=now() WHERE id=$1", [id]);
    return { ok: true };
  }
}
