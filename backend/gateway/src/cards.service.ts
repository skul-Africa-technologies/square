import { randomUUID } from "node:crypto";
import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { AuthenticatedUser } from "@square/kernel";
import { ApiException, DatabaseService, RedisService } from "@square/kernel";
import { insertOutboxEvent } from "@square/kernel";
import {
  CARD_ATTACHMENT_MAX_BYTES,
  CARD_ATTACHMENT_TOTAL_MAX_BYTES,
  CARD_FILE_EXTENSIONS,
  CARD_IMAGE_EXTENSIONS,
  CARD_MAX_ATTACHMENTS,
  MAX_MENTIONS,
  type CardTone,
} from "@square/shared";
import { cleanText, ClusterModerationService } from "./cluster-moderation.service";
import { ClusterGovernanceService } from "./cluster-governance.service";
import {
  MEDIA_STORAGE_MISCONFIGURED,
  describeCloudinaryError,
  destroyCloudinaryResource,
  hasCloudinaryCredentials,
  uploadImageBuffer,
  uploadRawBuffer,
} from "./cloudinary";
import { BACKEND_CONFIG } from "./tokens";
import { avatarReferenceForId } from "./avatar-media";
import { Inject } from "@nestjs/common";
import type { BackendConfig } from "@square/kernel";
import sharp from "sharp";

export type CardAttachmentRow = {
  id: string;
  kind: "image" | "file";
  name: string;
  size_bytes: string | number;
  mime: string;
  storage_url: string;
  thumb_url: string | null;
  display_url: string | null;
  width: number | null;
  height: number | null;
};

const IMAGE_MIMES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

const VIDEO_EXTENSIONS = new Set(["mp4", "m4v", "mov", "webm", "avi", "mkv", "mpeg", "mpg", "ogv", "3gp", "wmv", "flv"]);

const FILE_MIMES: Record<string, string[]> = {
  pdf: ["application/pdf"],
  doc: ["application/msword"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  xls: ["application/vnd.ms-excel"],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ppt: ["application/vnd.ms-powerpoint"],
  pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  txt: ["text/plain"],
  csv: ["text/csv", "text/plain"],
  zip: ["application/zip", "application/x-zip-compressed"],
};

/** Word-boundary, case-insensitive @all. "email@all.com" must NOT match. */
export function containsMentionAll(text: string): boolean {
  return /(?:^|[^A-Za-z0-9_])@all(?![A-Za-z0-9_-])/i.test(text);
}

/** Tag names in text (lower-case, de-duped, @all removed). Same rule as chat. */
export function mentionNamesInText(text: string): string[] {
  const mentions = [...text.matchAll(/(?:^|[^A-Za-z0-9_])@([A-Za-z][A-Za-z0-9_-]{1,63})/g)]
    .map(match => match[1].toLowerCase())
    .filter(name => name !== "all")
    .filter((name, index, all) => all.indexOf(name) === index);
  if (mentions.length > MAX_MENTIONS) {
    throw new ApiException(400, "too_many_mentions", `A message can mention at most ${MAX_MENTIONS} people`);
  }
  return mentions;
}

function extensionOf(name: string): string {
  const trimmed = name.trim().toLowerCase();
  const dot = trimmed.lastIndexOf(".");
  return dot >= 0 && dot < trimmed.length - 1 ? trimmed.slice(dot + 1) : "";
}

/** Magic-byte sniffing for the allowed sets. Returns the detected extension or null. */
export function sniffCardFile(buffer: Buffer): { ext: string; kind: "image" | "file" } | null {
  const starts = (bytes: number[], offset = 0) =>
    buffer.length >= offset + bytes.length && bytes.every((b, i) => buffer[offset + i] === b);
  const ascii = (from: number, to: number) => buffer.toString("ascii", from, to);
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { ext: "png", kind: "image" };
  if (starts([0xff, 0xd8, 0xff])) return { ext: "jpg", kind: "image" };
  if (buffer.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { ext: "webp", kind: "image" };
  if (starts([0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) || starts([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])) return { ext: "gif", kind: "image" };
  // OOXML (docx/xlsx/pptx) and zip share the PK signature; the extension disambiguates.
  if (starts([0x50, 0x4b, 0x03, 0x04])) return { ext: "zip", kind: "file" };
  if (ascii(0, 5) === "%PDF-") return { ext: "pdf", kind: "file" };
  if (starts([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return { ext: "doc", kind: "file" }; // OLE2: doc/xls/ppt
  return null;
}

function looksLikeText(buffer: Buffer): boolean {
  if (buffer.length === 0) return false;
  const sample = buffer.subarray(0, Math.min(buffer.length, 8192));
  if (sample.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(sample);
  } catch {
    return false;
  }
  let control = 0;
  for (const byte of sample) {
    if (byte < 9 || (byte > 13 && byte < 32)) control += 1;
  }
  return control === 0;
}

/**
 * Validate by BOTH filename extension and content. A renamed executable
 * (e.g. "notes.txt" containing ELF/MZ bytes) is rejected by the magic check.
 */
export function validateCardUpload(input: {
  name: string;
  declaredMime: string;
  buffer: Buffer;
}): { kind: "image" | "file"; ext: string; mime: string } {
  const { buffer } = input;
  if (buffer.length === 0) throw new ApiException(400, "validation_failed", "That file is empty", "file");
  if (buffer.length > CARD_ATTACHMENT_MAX_BYTES) {
    throw new ApiException(400, "validation_failed", "Each attachment must be 10 MB or smaller", "file");
  }
  const ext = extensionOf(input.name);
  if (VIDEO_EXTENSIONS.has(ext) || input.declaredMime.toLowerCase().startsWith("video/")) {
    throw new ApiException(415, "unsupported_media_type", "Videos are not allowed in cards", "file");
  }
  const isImageExt = (CARD_IMAGE_EXTENSIONS as readonly string[]).includes(ext);
  const isFileExt = (CARD_FILE_EXTENSIONS as readonly string[]).includes(ext);
  if (!isImageExt && !isFileExt) {
    throw new ApiException(400, "validation_failed", "Pictures and files only.", "file");
  }
  const sniffed = sniffCardFile(buffer);
  if (isImageExt) {
    if (!sniffed || sniffed.kind !== "image") {
      throw new ApiException(400, "validation_failed", "That picture is not a readable PNG, JPG, WebP or GIF image", "file");
    }
    const sniffExt = sniffed.ext === "jpg" ? "jpg" : sniffed.ext;
    const claimed = ext === "jpeg" ? "jpg" : ext;
    if (sniffExt !== claimed) {
      throw new ApiException(400, "validation_failed", "That picture's content does not match its file type", "file");
    }
    return { kind: "image", ext: claimed, mime: IMAGE_MIMES[claimed] };
  }
  // Files.
  if (ext === "txt" || ext === "csv") {
    if (!looksLikeText(buffer)) {
      throw new ApiException(400, "validation_failed", "That file is not a readable text or CSV file", "file");
    }
    return { kind: "file", ext, mime: ext === "csv" ? "text/csv" : "text/plain" };
  }
  if (ext === "zip" || ext === "docx" || ext === "xlsx" || ext === "pptx") {
    if (!sniffed || sniffed.ext !== "zip") {
      throw new ApiException(400, "validation_failed", "That file's content does not match its file type", "file");
    }
    return { kind: "file", ext, mime: FILE_MIMES[ext][0] };
  }
  if (ext === "pdf") {
    if (!sniffed || sniffed.ext !== "pdf") {
      throw new ApiException(400, "validation_failed", "That file's content does not match its file type", "file");
    }
    return { kind: "file", ext, mime: "application/pdf" };
  }
  // doc / xls / ppt are OLE2 containers.
  if (ext === "doc" || ext === "xls" || ext === "ppt") {
    if (!sniffed || sniffed.ext !== "doc") {
      throw new ApiException(400, "validation_failed", "That file's content does not match its file type", "file");
    }
    return { kind: "file", ext, mime: FILE_MIMES[ext][0] };
  }
  throw new ApiException(400, "validation_failed", "Pictures and files only.", "file");
}

type CardRequest = FastifyRequest & { user?: AuthenticatedUser };

export type AssetAccessRow = {
  community_id: string;
  role: string | null;
  can_post_roles: string[];
  hidden_from_members: boolean;
  allow_member_cards: boolean;
  allow_member_all: boolean;
  member_count: number;
};

@Injectable()
export class CardsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(CardsService.name);
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
    private readonly moderation: ClusterModerationService,
    private readonly governance: ClusterGovernanceService,
    @Inject(BACKEND_CONFIG) private readonly config: BackendConfig,
  ) {}

  onApplicationBootstrap(): void {
    this.timer = setTimeout(() => void this.cleanupStaged(), 60_000);
  }

  onApplicationShutdown(): void {
    if (this.timer) clearTimeout(this.timer);
  }

  /** Light hourly cleanup: delete staged uploads older than 24h (row + object). */
  private async cleanupStaged(): Promise<void> {
    try {
      const stale = await this.database.pool.query<{
        id: string;
        storage_public_id: string;
        kind: "image" | "file";
      }>(
        `SELECT id, storage_public_id, kind FROM chat.message_attachments
         WHERE message_id IS NULL AND created_at < now() - interval '24 hours'
         LIMIT 100`,
      );
      for (const row of stale.rows) {
        try {
          await destroyCloudinaryResource(this.config, row.storage_public_id, row.kind === "image" ? "image" : "raw");
        } catch {
          // Object may already be gone; the row still goes.
        }
        await this.database.pool.query("DELETE FROM chat.message_attachments WHERE id=$1 AND message_id IS NULL", [row.id]);
      }
    } catch (error) {
      this.logger.error("Staged attachment cleanup failed", error instanceof Error ? error.stack : undefined);
    } finally {
      this.timer = setTimeout(() => void this.cleanupStaged(), 60 * 60_000);
    }
  }

  private async assetRow(assetId: string, userId: string): Promise<AssetAccessRow> {
    const result = await this.database.pool.query<AssetAccessRow>(
      `SELECT c.id AS community_id, m.role, a.can_post_roles, a.hidden_from_members,
              c.allow_member_cards, c.allow_member_all, c.member_count
       FROM assets.assets a
       JOIN communities.communities c ON c.id=a.community_id
       LEFT JOIN communities.memberships m ON m.community_id=c.id AND m.user_id=$2
       WHERE a.id=$1 AND a.deleted_at IS NULL AND c.deleted_at IS NULL`,
      [assetId, userId],
    );
    const row = result.rows[0];
    if (!row) throw new ApiException(404, "not_found", "Asset not found");
    return row;
  }

  /** Card permission: member + can post here + (owner/admin OR allow_member_cards). */
  canCreateCard(row: AssetAccessRow): boolean {
    if (!row.role) return false;
    if (!row.can_post_roles.includes(row.role)) return false;
    if (row.hidden_from_members && row.role !== "owner" && row.role !== "admin") return false;
    return row.role === "owner" || row.role === "admin" || row.allow_member_cards;
  }

  /** @all permission: owner/admin always; members only when the cluster allows it. */
  canUseAll(row: AssetAccessRow): boolean {
    if (!row.role) return false;
    return row.role === "owner" || row.role === "admin" || row.allow_member_all;
  }

  async cardPermissions(assetId: string, userId: string) {
    const row = await this.assetRow(assetId, userId);
    return {
      canCreateCard: this.canCreateCard(row),
      canUseAll: this.canUseAll(row),
      memberCount: Number(row.member_count ?? 0),
    };
  }

  async inClusterAllPref(communityId: string, userId: string): Promise<boolean> {
    const result = await this.database.pool.query<{ notify_all: boolean }>(
      "SELECT notify_all FROM notifications.cluster_all_preferences WHERE community_id=$1 AND user_id=$2",
      [communityId, userId],
    );
    return result.rows[0]?.notify_all !== false;
  }

  /**
   * Abuse limits for @all, enforced on the server. Members: 1/hour + 3/day per
   * cluster. Admins: 10/hour. Friendly inline error, draft kept client-side.
   */
  private async assertAllLimit(communityId: string, userId: string, role: string | null): Promise<void> {
    const hour = await this.database.pool.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM chat.messages
       WHERE author_id=$1 AND mentions_all=true AND asset_id IN (
         SELECT id FROM assets.assets WHERE community_id=$2
       ) AND created_at > now() - interval '1 hour'`,
      [userId, communityId],
    );
    const hourCount = Number(hour.rows[0]?.n ?? 0);
    if (role === "owner" || role === "admin") {
      if (hourCount >= 10) {
        throw new ApiException(429, "all_rate_limited", "You can use @all 10 times per hour here");
      }
      return;
    }
    if (hourCount >= 1) {
      throw new ApiException(429, "all_rate_limited", "You can use @all once per hour here");
    }
    const day = await this.database.pool.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM chat.messages
       WHERE author_id=$1 AND mentions_all=true AND asset_id IN (
         SELECT id FROM assets.assets WHERE community_id=$2
       ) AND created_at > now() - interval '1 day'`,
      [userId, communityId],
    );
    if (Number(day.rows[0]?.n ?? 0) >= 3) {
      throw new ApiException(429, "all_rate_limited", "You can use @all up to 3 times a day here");
    }
  }

  private async assertCardRateLimit(communityId: string, userId: string, role: string | null): Promise<void> {
    const staff = role === "owner" || role === "admin";
    const perUser = staff ? 6 : 3;
    const perCluster = staff ? 40 : 20;
    const tenMin = await this.database.pool.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM chat.messages
       WHERE author_id=$1 AND kind='card' AND created_at > now() - interval '10 minutes'`,
      [userId],
    );
    if (Number(tenMin.rows[0]?.n ?? 0) >= perUser) {
      throw new ApiException(429, "card_rate_limited", `You can post ${perUser} cards every 10 minutes`);
    }
    const day = await this.database.pool.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM chat.messages message
       JOIN assets.assets asset ON asset.id=message.asset_id
       WHERE asset.community_id=$1 AND message.kind='card' AND message.created_at > now() - interval '1 day'`,
      [communityId],
    );
    if (Number(day.rows[0]?.n ?? 0) >= perCluster) {
      throw new ApiException(429, "card_rate_limited", `This cluster is limited to ${perCluster} cards a day`);
    }
  }

  /**
   * Stage an upload: owned by the uploader, attached to nothing. The card that
   * uses it claims it exactly once. Images are EXIF-stripped via sharp and get
   * thumb/display variants; files are stored raw and served as downloads.
   */
  async stageAttachment(request: CardRequest, fileName: string, buffer: Buffer, declaredMime: string) {
    const userId = String(request.user?.id ?? "");
    if (!userId) throw new ApiException(401, "unauthenticated", "Sign in to continue");
    if (!this.config.UPLOADS_ENABLED) throw new ApiException(403, "uploads_disabled", "Uploads are unavailable");
    if (!hasCloudinaryCredentials(this.config)) {
      throw new ApiException(503, MEDIA_STORAGE_MISCONFIGURED, "Couldn't upload the file. Please try again.");
    }
    const cleanName = cleanText(fileName || "attachment", 160).replace(/[/\\]/g, "_") || "attachment";
    const validated = validateCardUpload({ name: cleanName, declaredMime, buffer });
    const id = randomUUID();
    const folder = `square/card-attachments/${userId}`;

    if (validated.kind === "image") {
      let processed: Buffer;
      let width = 0;
      let height = 0;
      try {
        const meta = await sharp(buffer, { limitInputPixels: 40_000_000 }).metadata();
        if (!meta.format || !meta.width || !meta.height) throw new Error("bad image");
        width = meta.width;
        height = meta.height;
        // rotate() applies EXIF orientation; re-encoding drops EXIF/GPS.
        processed = await sharp(buffer, { limitInputPixels: 40_000_000 }).rotate().toBuffer();
      } catch {
        throw new ApiException(400, "validation_failed", "That picture is not a readable image", "file");
      }
      let cloud: Awaited<ReturnType<typeof uploadImageBuffer>>;
      try {
        cloud = await uploadImageBuffer(this.config, processed, {
          folder,
          public_id: id,
          overwrite: false,
          timeout: 45_000,
        });
      } catch (error) {
        const failure = describeCloudinaryError(error);
        throw new ApiException(failure.status, failure.code, failure.message);
      }
      const base = String(cloud.secure_url ?? "");
      if (!base.includes("/upload/")) throw new ApiException(502, "media_upload_failed", "Storage returned an invalid URL");
      const variant = (transform: string) => base.replace("/upload/", `/upload/${transform}/`);
      const row = {
        id,
        kind: "image" as const,
        name: cleanName,
        sizeBytes: buffer.length,
        mime: validated.mime,
        url: variant("c_limit,w_1600,f_webp,q_auto"),
        thumbUrl: variant("c_limit,w_320,f_webp,q_auto"),
        displayUrl: variant("c_limit,w_1600,f_webp,q_auto"),
        width,
        height,
      };
      await this.database.pool.query(
        `INSERT INTO chat.message_attachments
           (id,message_id,uploader_id,kind,storage_public_id,storage_url,thumb_url,display_url,name,size_bytes,mime,width,height)
         VALUES ($1,NULL,$2,'image',$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [id, userId, cloud.public_id, base, row.thumbUrl, row.displayUrl, cleanName, buffer.length, validated.mime, width, height],
      );
      return row;
    }

    let cloud: Awaited<ReturnType<typeof uploadRawBuffer>>;
    try {
      cloud = await uploadRawBuffer(this.config, buffer, {
        folder,
        public_id: `${id}.${validated.ext}`,
        overwrite: false,
        timeout: 45_000,
      });
    } catch (error) {
      const failure = describeCloudinaryError(error);
      throw new ApiException(failure.status, failure.code, failure.message);
    }
    const url = String(cloud.secure_url ?? "");
    if (!url) throw new ApiException(502, "media_upload_failed", "Storage returned an invalid URL");
    await this.database.pool.query(
      `INSERT INTO chat.message_attachments
         (id,message_id,uploader_id,kind,storage_public_id,storage_url,thumb_url,display_url,name,size_bytes,mime,width,height)
       VALUES ($1,NULL,$2,'file',$3,$4,NULL,NULL,$5,$6,$7,NULL,NULL)`,
      [id, userId, cloud.public_id, url, cleanName, buffer.length, validated.mime],
    );
    return {
      id,
      kind: "file" as const,
      name: cleanName,
      sizeBytes: buffer.length,
      mime: validated.mime,
      url,
    };
  }

  /**
   * Create a card in the existing chat pipeline, mirrored into feeds.posts
   * (same id) so the channel list renders it in order. Idempotent on
   * (asset_id, client_msg_id). Governance rules run on title+body.
   */
  async createCard(
    request: CardRequest,
    assetId: string,
    input: { tone: CardTone; title?: string; body?: string; attachmentIds: string[]; clientMsgId?: string; art?: string | null; ctaLabel?: string | null; ctaUrl?: string | null },
  ) {
    const userId = String(request.user?.id ?? "");
    if (!userId) throw new ApiException(401, "unauthenticated", "Sign in to continue");
    if (input.attachmentIds.length > CARD_MAX_ATTACHMENTS) {
      throw new ApiException(400, "validation_failed", "A card can have at most 4 attachments", "attachmentIds");
    }
    const clientMsgId = input.clientMsgId ?? randomUUID();
    const title = cleanText(input.title ?? "", 60);
    const body = cleanText(input.body ?? "", 300);
    if (!title && !body) throw new ApiException(400, "validation_failed", "A card needs a title or text", "title");
    if (body && (body.match(/\n/g)?.length ?? 0) > 8) throw new ApiException(400, "validation_failed", "Text can have at most 8 line breaks", "body");
    const governanceText = `${title}\n${body}`;
    const mentionsAllText = containsMentionAll(governanceText);
    const tagNames = mentionNamesInText(governanceText);
    const mentionedUserIds: string[] = [];

    let pendingFindings: Awaited<ReturnType<ClusterGovernanceService["precheck"]>> | null = null;
    let communityId = "";
    let messageId = "";
    let mentionsAll = false;

    const created = await this.database.transaction(async (client) => {
      const access = await client.query<AssetAccessRow>(
        `SELECT c.id AS community_id, m.role, a.can_post_roles, a.hidden_from_members,
                c.allow_member_cards, c.allow_member_all, c.member_count
         FROM assets.assets a
         JOIN communities.communities c ON c.id=a.community_id
         LEFT JOIN communities.memberships m ON m.community_id=c.id AND m.user_id=$2
         WHERE a.id=$1 AND a.deleted_at IS NULL AND c.deleted_at IS NULL`,
        [assetId, userId],
      );
      const row = access.rows[0];
      if (!row) throw new ApiException(404, "not_found", "Asset not found");
      if (!this.canCreateCard(row)) {
        throw new ApiException(403, "card_forbidden", "You can't create cards here");
      }
      communityId = row.community_id;
      await this.moderation.assertCanInteract(communityId, userId);
      await this.assertCardRateLimit(communityId, userId, row.role);

      const existing = await client.query<Record<string, unknown>>(
        "SELECT * FROM chat.messages WHERE asset_id=$1 AND client_msg_id=$2",
        [assetId, clientMsgId],
      );
      if (existing.rows[0]) {
        if (existing.rows[0].author_id !== userId) {
          throw new ApiException(409, "conflict", "Message id was already used");
        }
        messageId = String(existing.rows[0].id);
        return existing.rows[0];
      }

      // Verify and claim attachments exactly once.
      let totalBytes = 0;
      const claimed: CardAttachmentRow[] = [];
      if (input.attachmentIds.length > 0) {
        const found = await client.query<CardAttachmentRow>(
          `SELECT id,kind,name,size_bytes::text AS size_bytes,mime,storage_url,thumb_url,display_url,width,height
           FROM chat.message_attachments
           WHERE id=ANY($1::text[]) AND uploader_id=$2 AND message_id IS NULL
           FOR UPDATE`,
          [input.attachmentIds, userId],
        );
        if (found.rows.length !== new Set(input.attachmentIds).size) {
          throw new ApiException(400, "validation_failed", "An attachment is missing, already used, or not yours", "attachmentIds");
        }
        for (const att of found.rows) {
          totalBytes += Number(att.size_bytes);
          if (att.kind !== "image" && att.kind !== "file") {
            throw new ApiException(400, "validation_failed", "An attachment is not valid", "attachmentIds");
          }
        }
        if (totalBytes > CARD_ATTACHMENT_TOTAL_MAX_BYTES) {
          throw new ApiException(400, "validation_failed", "Attachments total more than 25 MB", "attachmentIds");
        }
        claimed.push(...found.rows);
      }

      const precheck = await this.governance.precheck({
        communityId,
        userId,
        role: row.role as "owner" | "admin" | "member" | null,
        assetId,
        messageId: clientMsgId,
        messageKind: "chat",
        text: governanceText,
      });
      if (precheck?.blocked) {
        throw new ApiException(400, precheck.blocked.code, precheck.blocked.message);
      }
      pendingFindings = precheck;

      mentionsAll = mentionsAllText && this.canUseAll(row);
      if (mentionsAll) await this.assertAllLimit(communityId, userId, row.role);

      const seq = Number(await this.redis.client.hincrby(`seq:${assetId}`, "seq", 1));
      const id = randomUUID();
      messageId = id;
      // The feed body carries title+body so existing list rendering, search and
      // report snapshots keep working; structured fields live on chat.messages.
      const feedBody = `${title}\n${body}`;
      await client.query(
        `INSERT INTO chat.messages
           (id,asset_id,author_id,body,content,seq,client_msg_id,kind,card_title,card_body,card_tone,card_art,card_cta_label,card_cta_url,mentions_all,created_at)
         VALUES ($1,$2,$3,$4,$4,$5,$6,'card',$7,$8,$9,$10,$11,$12,$13,now())`,
        [id, assetId, userId, feedBody, seq, clientMsgId, title, body, input.tone, input.art ?? null, input.ctaLabel ?? null, input.ctaUrl ?? null, mentionsAll],
      );
      await client.query(
        `INSERT INTO feeds.posts (id,asset_id,author_id,title,body,media_ids,pinned,comments_enabled,status)
         VALUES ($1,$2,$3,$4,$5,$6,false,true,NULL)`,
        [id, assetId, userId, title, feedBody, input.attachmentIds],
      );
      for (const [index, att] of claimed.entries()) {
        await client.query(
          "UPDATE chat.message_attachments SET message_id=$1,used_at=now(),position=$2 WHERE id=$3 AND message_id IS NULL",
          [id, index, att.id],
        );
      }
      if (mentionsAll) {
        await insertOutboxEvent(client, {
          id: randomUUID(),
          type: "mention.all",
          version: 1,
          timestamp: new Date().toISOString(),
          actor: userId,
          data: { messageId: id, assetId, communityId, kind: "card", title },
        });
      }
      for (const name of tagNames) {
        const mentioned = await client.query<{ id: string }>(
          `SELECT profile.id FROM users.profiles profile
           JOIN communities.memberships membership ON membership.user_id=profile.id
           JOIN assets.assets asset ON asset.community_id=membership.community_id
           WHERE asset.id=$2 AND lower(profile.username)=lower($1)
             AND profile.deleted_at IS NULL AND profile.id<>$3`,
          [name, assetId, userId],
        );
        if (mentioned.rows[0]) {
          await client.query(
            "INSERT INTO chat.mentions (id,message_id,user_id,asset_id) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING",
            [randomUUID(), id, mentioned.rows[0].id, assetId],
          );
          await this.redis.client.hincrby(`ment:${mentioned.rows[0].id}`, assetId, 1);
          mentionedUserIds.push(mentioned.rows[0].id);
        }
      }
      const result = await client.query<Record<string, unknown>>(
        `SELECT m.*,p.username AS author_username,p.avatar_id AS author_avatar
         FROM chat.messages m JOIN users.profiles p ON p.id=m.author_id WHERE m.id=$1`,
        [id],
      );
      return result.rows[0];
    });

    if (pendingFindings && (pendingFindings as { findings: unknown[] }).findings.length > 0) {
      await this.governance.finalize((pendingFindings as { findings: never[] }).findings, {
        communityId,
        userId,
        role: null,
        assetId,
        messageId,
        messageKind: "chat",
        text: governanceText,
      });
    }

    this.logger.log(`message.created source=client kind=card messageId=${messageId} assetId=${assetId} authorId=${userId} mentionsAll=${mentionsAll}`);
    const attachments = await this.database.pool.query<CardAttachmentRow>(
      `SELECT id,kind,name,size_bytes::text AS size_bytes,mime,storage_url,thumb_url,display_url,width,height
       FROM chat.message_attachments WHERE message_id=$1 ORDER BY position,created_at`,
      [messageId],
    );
    const assetName = await this.database.pool.query<{ name: string }>(
      "SELECT name FROM assets.assets WHERE id=$1",
      [assetId],
    );
    const communityName = await this.database.pool.query<{ name: string }>(
      "SELECT name FROM communities.communities WHERE id=$1",
      [communityId],
    );
    const author = await this.database.pool.query<{ username: string; avatar_id: string | null }>(
      "SELECT username, avatar_id FROM users.profiles WHERE id=$1",
      [userId],
    );
    const authorAvatar = avatarReferenceForId(author.rows[0]?.avatar_id);
    const createdAt = created.created_at instanceof Date
      ? (created.created_at as Date).toISOString()
      : String(created.created_at ?? new Date().toISOString());

    return {
      id: messageId,
      kind: "card" as const,
      clientMsgId,
      assetId,
      authorId: userId,
      authorUsername: author.rows[0]?.username ?? "",
      ...(authorAvatar ? { authorAvatar } : {}),
      content: `${title}\n${body}`,
      card: {
        tone: input.tone,
        title,
        body,
        art: input.art ?? null,
        ctaLabel: input.ctaLabel ?? null,
        ctaUrl: input.ctaUrl ?? null,
        attachments: attachments.rows.map((att) => ({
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
        })),
      },
      mentionsAll,
      assetName: assetName.rows[0]?.name ?? assetId,
      communityName: communityName.rows[0]?.name ?? "",
      createdAt,
      reactions: [] as unknown[],
      mentionedUserIds,
      deleted: false,
    };
  }

  async listAnnouncements(userId: string, cursor: string | null, limit = 20) {
    const pageLimit = Math.min(Math.max(limit, 1), 50);
    const cursorClause = cursor
      ? `AND (m.created_at, m.id) < (SELECT created_at, id FROM chat.messages WHERE id=$3)`
      : "";
    const params: unknown[] = [userId, pageLimit];
    if (cursor) params.push(cursor);
    const result = await this.database.pool.query<Record<string, unknown>>(
      `SELECT m.id, m.asset_id, m.author_id, m.body, m.content, m.created_at, m.card_tone, m.card_title, m.card_body, m.card_art, m.card_cta_label, m.card_cta_url, m.mentions_all,
              a.name AS asset_name, a.slug AS asset_slug, c.id AS community_id, c.name AS community_name, c.slug AS community_slug,
              u.username AS author_username, u.avatar_id AS author_avatar_id
       FROM chat.messages m
       JOIN assets.assets a ON a.id=m.asset_id AND a.deleted_at IS NULL
       JOIN communities.communities c ON c.id=a.community_id AND c.deleted_at IS NULL
       JOIN users.profiles u ON u.id=m.author_id
       JOIN communities.memberships mem ON mem.community_id=c.id AND mem.user_id=$1
       WHERE m.kind='card' AND m.deleted_at IS NULL
         ${cursor ? "AND (m.created_at, m.id) < (SELECT mm.created_at, mm.id FROM chat.messages mm WHERE mm.id=$3)" : ""}
       ORDER BY m.created_at DESC, m.id DESC
       LIMIT $2`,
      params,
    );
    const rows = result.rows;
    const hasMore = rows.length > pageLimit;
    const pageRows = hasMore ? rows.slice(0, pageLimit) : rows;
    // attachments
    const items = await Promise.all(pageRows.map(async (row) => {
      const atts = await this.database.pool.query<{ id: string; kind: string; name: string; size_bytes: string; mime: string; storage_url: string; thumb_url: string | null; display_url: string | null; width: number | null; height: number | null }>(
        "SELECT id,kind,name,size_bytes::text AS size_bytes,mime,storage_url,thumb_url,display_url,width,height FROM chat.message_attachments WHERE message_id=$1 ORDER BY position,created_at",
        [String(row.id)],
      );
      const attachments = atts.rows.map((att) => ({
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
      const authorAvatar = row.author_avatar_id ? { id: String(row.author_avatar_id) } : undefined;
      return {
        id: String(row.id),
        assetId: String(row.asset_id),
        authorId: String(row.author_id),
        authorUsername: String(row.author_username ?? ""),
        ...(authorAvatar ? { authorAvatar } : {}),
        content: String(row.content ?? row.body ?? ""),
        createdAt: row.created_at instanceof Date ? (row.created_at as Date).toISOString() : String(row.created_at),
        communityId: String(row.community_id),
        communityName: String(row.community_name),
        communitySlug: String(row.community_slug),
        assetName: String(row.asset_name),
        assetSlug: String(row.asset_slug),
        kind: "card" as const,
        card: {
          tone: row.card_tone,
          title: String(row.card_title ?? ""),
          body: String(row.card_body ?? ""),
          art: row.card_art ?? null,
          ctaLabel: row.card_cta_label ?? null,
          ctaUrl: row.card_cta_url ?? null,
          attachments,
        },
        mentionsAll: Boolean(row.mentions_all),
        reactions: [],
      };
    }));
    const nextCursor = hasMore && pageRows.length > 0 ? pageRows[pageRows.length - 1].id : null;
    return { items, page: { next: nextCursor, prev: null } };
  }

  /**
   * Fan-out worker body: one outbox event per @all message, processed with
   * consumer-receipt idempotency in batches of ~500. Recipients: members who
   * can read the asset, excluding sender, blocked/banned, muted cluster and
   * per-user opt-out. Push delivery stays flag-gated elsewhere
   * (ENABLE_PUSH=false default); in-app notices are always written.
   */
  async fanOutMentionAll(eventData: { messageId: string; assetId: string; communityId: string; kind?: string; title?: string }): Promise<number> {
    const { messageId, assetId, communityId } = eventData;
    // Already-notified count drives the next 500-row batch; notices are
    // deduped by (user, key) so a retried batch cannot double-notify.
    const already = await this.database.pool.query<{ n: string }>(
      "SELECT count(*)::text AS n FROM notifications.notices WHERE dedupe_key LIKE $1",
      [`mention-all:${messageId}:%`],
    );
    const offset = Number(already.rows[0]?.n ?? 0);
    const recipients = await this.database.pool.query<{ user_id: string }>(
      `SELECT membership.user_id AS user_id
       FROM communities.memberships membership
       JOIN assets.assets asset ON asset.community_id=membership.community_id AND asset.id=$2
       JOIN chat.messages message ON message.id=$3
       WHERE membership.community_id=$1
         AND membership.user_id<>message.author_id
         AND membership.role=ANY(asset.can_read_roles)
         AND (NOT asset.hidden_from_members OR membership.role IN ('owner','admin'))
         AND NOT EXISTS (
           SELECT 1 FROM users.blocks block
           WHERE (block.blocker_id=message.author_id AND block.blocked_id=membership.user_id)
              OR (block.blocker_id=membership.user_id AND block.blocked_id=message.author_id)
         )
         AND NOT EXISTS (
           SELECT 1 FROM communities.member_restrictions restriction
           WHERE restriction.community_id=membership.community_id AND restriction.user_id=membership.user_id
             AND (restriction.restriction='banned'
               OR (restriction.restriction='timeout' AND restriction.expires_at>now()))
         )
         AND NOT EXISTS (
           SELECT 1 FROM notifications.community_preferences pref
           WHERE pref.community_id=membership.community_id AND pref.user_id=membership.user_id AND pref.value='muted'
         )
         AND NOT EXISTS (
           SELECT 1 FROM notifications.cluster_all_preferences allpref
           WHERE allpref.community_id=membership.community_id AND allpref.user_id=membership.user_id AND allpref.notify_all=false
         )
       ORDER BY membership.user_id
       LIMIT 500 OFFSET $4`,
      [communityId, assetId, messageId, offset],
    );

    const author = await this.database.pool.query<{ username: string; author_id: string }>(
      "SELECT username,author_id FROM users.profiles p JOIN chat.messages m ON m.author_id=p.id WHERE m.id=$1",
      [messageId],
    );
    const assetName = await this.database.pool.query<{ name: string }>(
      "SELECT name FROM assets.assets WHERE id=$1",
      [assetId],
    );
    const senderName = author.rows[0]?.username ?? "Someone";
    const isCard = eventData.kind === "card";
    let written = 0;
    for (const recipient of recipients.rows) {
      await this.moderation.notify({
        userId: recipient.user_id,
        communityId,
        kind: "mention.all",
        title: isCard
          ? `${senderName} posted a card in #${assetName.rows[0]?.name ?? "the channel"}`
          : `${senderName} mentioned everyone in #${assetName.rows[0]?.name ?? "the channel"}`,
        body: eventData.title ?? "",
        data: { messageId, assetId, communityId, mentionsAll: true },
        dedupeKey: `mention-all:${messageId}:${recipient.user_id}`,
      });
      written += 1;
    }
    return written;
  }
}
