import {
  communityDetailSchema,
  communitySchema,
  type Community,
  type CommunityDetail,
  type ExploreCommunity,
  type Paginated,
  type Post,
  type ReplyPreview,
} from "@square/shared";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function avatarValue(value: unknown): { id: string; url?: string } | undefined {
  if (typeof value === "string" && value.length > 0) return { id: value };
  if (!isRecord(value)) return undefined;
  const id = optionalString(value.id);
  if (!id) return undefined;
  const url = optionalString(value.url);
  return url ? { id, url } : { id };
}

function numericValue(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

export function normalizeCommunity(value: unknown): Community {
  if (!isRecord(value)) return communitySchema.parse(value);
  const role = value.role;
  return communitySchema.parse({
    id: value.id,
    name: value.name,
    slug: value.slug,
    blurb: value.blurb,
    description: optionalString(value.description),
    guidelines: optionalString(value.guidelines),
    memberCount: numericValue(value.memberCount ?? value.member_count),
    category: value.category,
    schoolName: optionalString(value.schoolName ?? value.school_name),
    avatar: optionalString(value.avatar),
    iconUrl: optionalString(value.iconUrl ?? value.icon_url),
    iconThumbUrl: optionalString(value.iconThumbUrl ?? value.icon_thumb_url),
    bannerUrl: optionalString(value.bannerUrl ?? value.banner_url),
    categories: Array.isArray(value.categories) ? value.categories : undefined,
    tags: Array.isArray(value.tags) ? value.tags : undefined,
    roles: Array.isArray(value.roles) ? value.roles : undefined,
    members: Array.isArray(value.members) ? value.members : undefined,
    onlineCount: numericValue(value.onlineCount ?? value.online_count),
    joined: value.joined ?? (typeof role === "string" && role.length > 0),
    isPublic: value.isPublic ?? value.is_public,
    allowMemberCards: typeof value.allowMemberCards === "boolean" ? value.allowMemberCards : typeof value.allow_member_cards === "boolean" ? value.allow_member_cards : undefined,
    allowMemberAll: typeof value.allowMemberAll === "boolean" ? value.allowMemberAll : typeof value.allow_member_all === "boolean" ? value.allow_member_all : undefined,
    notifyAll: typeof value.notifyAll === "boolean" ? value.notifyAll : typeof value.notify_all === "boolean" ? value.notify_all : undefined,
    role,
    unreadCount: value.unreadCount ?? value.unread_count,
    mentions: value.mentions,
  });
}

function normalizeAsset(value: unknown, communityId: string): unknown {
  if (!isRecord(value)) return value;
  const rawPermissions = isRecord(value.permissions)
    ? value.permissions
    : {
        canRead: value.can_read_roles,
        canPost: value.can_post_roles,
        canPin: value.can_pin_roles,
      };
  const permissions = {
    canRead: Array.isArray(rawPermissions.canRead) ? rawPermissions.canRead : undefined,
    canPost: Array.isArray(rawPermissions.canPost) ? rawPermissions.canPost : undefined,
    canPin: Array.isArray(rawPermissions.canPin) ? rawPermissions.canPin : undefined,
  };
  return {
    id: value.id,
    communityId: value.communityId ?? value.community_id ?? communityId,
    name: value.name,
    slug: value.slug,
    description: optionalString(value.description),
    kind: value.kind,
    category: value.category,
    template: optionalString(value.template),
    permissions,
    isDefault: value.isDefault ?? value.is_default,
    catalogKey: optionalString(value.catalogKey ?? value.catalog_key),
    order: numericValue(value.order ?? value.sort_order),
    hiddenFromMembers: value.hiddenFromMembers ?? value.hidden_from_members,
    icon: optionalString(value.icon),
    locked: value.locked === true,
    unreadCount: numericValue(value.unreadCount ?? value.unread_count),
    mentions: numericValue(value.mentions),
    lastReadPostId: value.lastReadPostId ?? value.last_read_post_id,
  };
}

/**
 * The real listPosts endpoint returns raw snake_case post rows
 * (body, author_username, created_at...). Normalize them to the Post shape
 * the UI renders, and drop rows with no id/body so an empty asset can never
 * render a placeholder "#user" row with stray dividers.
 */
export function normalizePostList(value: unknown): Paginated<Post> {
  if (!isRecord(value) || !Array.isArray(value.items)) {
    return { items: [], nextCursor: null };
  }
  const items: Post[] = [];
  for (const raw of value.items) {
    if (!isRecord(raw)) continue;
    const id = optionalString(raw.id);
    const content = optionalString(raw.content ?? raw.body);
    if (!id || !content) continue;
    const rawCard = isRecord(raw.card) ? raw.card : null;
    const kind = raw.kind === "card" || raw.card_kind === "card" ? "card" : "message";
    const attachments = rawCard && Array.isArray(rawCard.attachments)
      ? rawCard.attachments
          .filter((att): att is Record<string, unknown> => isRecord(att))
          .map((att) => ({
            id: optionalString(att.id) ?? "",
            kind: att.kind === "image" ? "image" as const : "file" as const,
            name: optionalString(att.name) ?? "attachment",
            sizeBytes: numericValue(att.sizeBytes ?? att.size_bytes) ?? 0,
            mime: optionalString(att.mime) ?? "application/octet-stream",
            url: optionalString(att.url) ?? "",
            thumbUrl: optionalString(att.thumbUrl ?? att.thumb_url),
            displayUrl: optionalString(att.displayUrl ?? att.display_url),
            width: numericValue(att.width),
            height: numericValue(att.height),
          }))
          .filter((att) => att.id && att.url)
      : [];
    const rawTopAttachments = Array.isArray(raw.attachments)
      ? raw.attachments
          .filter((att): att is Record<string, unknown> => isRecord(att))
          .map((att) => ({
            id: optionalString(att.id) ?? "",
            kind: att.kind === "image" ? "image" as const : "file" as const,
            name: optionalString(att.name) ?? "attachment",
            sizeBytes: numericValue(att.sizeBytes ?? att.size_bytes) ?? 0,
            mime: optionalString(att.mime) ?? "application/octet-stream",
            url: optionalString(att.url) ?? "",
            thumbUrl: optionalString(att.thumbUrl ?? att.thumb_url),
            displayUrl: optionalString(att.displayUrl ?? att.display_url),
            width: numericValue(att.width),
            height: numericValue(att.height),
          }))
          .filter((att) => att.id && att.url)
      : [];
    items.push({
      id,
      assetId: optionalString(raw.assetId ?? raw.asset_id) ?? "",
      authorId: optionalString(raw.authorId ?? raw.author_id) ?? "",
      authorUsername: optionalString(raw.authorUsername ?? raw.author_username),
      authorAvatar: avatarValue(raw.authorAvatar ?? raw.author_avatar),
      rank: optionalString(raw.rank),
      content,
      createdAt: optionalString(raw.createdAt ?? raw.created_at) ?? "",
      pinned: raw.pinned === true,
      communityId: optionalString(raw.communityId ?? raw.community_id),
      communityName: optionalString(raw.communityName ?? raw.community_name),
      communitySlug: optionalString(raw.communitySlug ?? raw.community_slug),
      assetName: optionalString(raw.assetName ?? raw.asset_name),
      assetSlug: optionalString(raw.assetSlug ?? raw.asset_slug),
      replyToId: optionalString(raw.replyToId ?? raw.reply_to_id),
      replyPreview: isRecord(raw.replyPreview ?? raw.reply_preview)
        ? (raw.replyPreview ?? raw.reply_preview) as ReplyPreview
        : undefined,
      deleted: raw.deleted === true,
      reactions: Array.isArray(raw.reactions) ? raw.reactions : [],
      mentionedUserIds: Array.isArray(raw.mentionedUserIds ?? raw.mentioned_user_ids)
        ? ((raw.mentionedUserIds ?? raw.mentioned_user_ids) as string[])
        : undefined,
      kind: kind as "message" | "card",
      mentionsAll: raw.mentionsAll === true || raw.mentions_all === true,
      attachments: kind !== "card" && rawTopAttachments.length > 0 ? rawTopAttachments : undefined,
      card: kind === "card" && rawCard ? {
        tone: (rawCard.tone === "red" || rawCard.tone === "green" || rawCard.tone === "orange" || rawCard.tone === "blue" || rawCard.tone === "purple") ? rawCard.tone : "blue",
        title: optionalString(rawCard.title) ?? "",
        body: optionalString(rawCard.body) ?? content,
        art: (rawCard.art === "welcome" || rawCard.art === "event" || rawCard.art === "update" || rawCard.art === "announcement" || rawCard.art === "code" || rawCard.art === "alert" || rawCard.art === "hero") ? rawCard.art : null,
        ctaLabel: optionalString(rawCard.ctaLabel ?? rawCard.cta_label),
        ctaUrl: optionalString(rawCard.ctaUrl ?? rawCard.cta_url),
        attachments,
      } : undefined,
      cardPermissions: isRecord(raw.cardPermissions) ? {
        canCreateCard: raw.cardPermissions.canCreateCard === true,
        canUseAll: raw.cardPermissions.canUseAll === true,
        memberCount: numericValue(raw.cardPermissions.memberCount) ?? 0,
      } : undefined,
    });
  }
  const page = isRecord(value.page) ? value.page : {};
  return { items, nextCursor: optionalString(page.next) ?? null };
}

export function normalizeCommunityDetail(value: unknown): CommunityDetail {
  if (!isRecord(value)) return communityDetailSchema.parse(value);
  const sourceCommunity = isRecord(value.community) ? value.community : value;
  const community = normalizeCommunity(sourceCommunity);
  const assets = Array.isArray(value.assets)
    ? value.assets.map((asset) => normalizeAsset(asset, community.id))
    : [];
  return communityDetailSchema.parse({ community, assets });
}

export function normalizeCommunityList(value: unknown): Community[] {
  if (!Array.isArray(value)) throw new TypeError("Community list response must be an array");
  return value.map(normalizeCommunity);
}

export function normalizeExploreCommunityPage(value: unknown): Paginated<ExploreCommunity> {
  if (!isRecord(value) || !Array.isArray(value.items)) {
    throw new TypeError("Community discovery response must contain an items array");
  }
  const items = value.items.map((item) => {
    if (!isRecord(item)) throw new TypeError("Community discovery item must be an object");
    return {
      ...normalizeCommunity(item),
      relation: item.relation === "member" ? ("member" as const) : ("none" as const),
    };
  });
  const nextCursor = typeof value.nextCursor === "string" || value.nextCursor === null
    ? value.nextCursor
    : undefined;
  return { items, ...(nextCursor !== undefined ? { nextCursor } : {}) };
}
