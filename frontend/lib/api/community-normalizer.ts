import {
  communityDetailSchema,
  communitySchema,
  type Community,
  type CommunityDetail,
  type ExploreCommunity,
  type Paginated,
} from "@square/shared";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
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
    locked: value.locked === true,
    unreadCount: numericValue(value.unreadCount ?? value.unread_count),
    mentions: numericValue(value.mentions),
    lastReadPostId: value.lastReadPostId ?? value.last_read_post_id,
  };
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
