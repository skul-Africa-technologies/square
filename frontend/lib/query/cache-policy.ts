/**
 * One place for every cache duration. Query keys are grouped by their first
 * segment, so a new query automatically gets the policy of its resource.
 */
export const SECOND = 1_000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;

export type CacheGroup =
  | "identity"
  | "static"
  | "my-communities"
  | "community"
  | "dm"
  | "messages"
  | "discovery"
  | "profile"
  | "counts"
  | "search"
  | "content"
  | "default";

export type CachePolicy = {
  /** How long data is fresh. Fresh data is served with no request. */
  staleTime: number;
  /** How long unused data stays in memory before it is dropped. */
  gcTime: number;
};

const POLICIES: Record<CacheGroup, CachePolicy> = {
  identity: { staleTime: 5 * MINUTE, gcTime: HOUR },
  static: { staleTime: 24 * HOUR, gcTime: HOUR },
  "my-communities": { staleTime: 5 * MINUTE, gcTime: HOUR },
  community: { staleTime: 3 * MINUTE, gcTime: HOUR },
  dm: { staleTime: MINUTE, gcTime: HOUR },
  messages: { staleTime: 30 * SECOND, gcTime: HOUR },
  discovery: { staleTime: 5 * MINUTE, gcTime: HOUR },
  profile: { staleTime: 10 * MINUTE, gcTime: HOUR },
  counts: { staleTime: 30 * SECOND, gcTime: HOUR },
  search: { staleTime: 2 * MINUTE, gcTime: 30 * MINUTE },
  content: { staleTime: 2 * MINUTE, gcTime: HOUR },
  default: { staleTime: MINUTE, gcTime: 30 * MINUTE },
};

const GROUP_BY_KEY: Record<string, CacheGroup> = {
  me: "identity",
  settings: "identity",
  session: "identity",

  "asset-catalog": "static",
  ranks: "static",
  rank: "static",
  badges: "static",
  schools: "static",

  "my-communities": "my-communities",
  communities: "my-communities",

  community: "community",
  "community-assets": "community",
  "community-invites": "community",
  members: "community",

  conversations: "dm",
  conversation: "dm",
  blocked: "dm",

  messages: "messages",
  mentions: "messages",

  discover: "discovery",
  "home-feed": "discovery",
  events: "discovery",
  "explore-communities": "discovery",

  profile: "profile",
  "profile-projects": "profile",
  "profile-activity": "profile",
  "profile-badges": "profile",
  "shared-communities": "profile",

  unread: "counts",
  notifications: "counts",
  presence: "counts",

  search: "search",
  "search-suggested": "search",

  posts: "content",
  items: "content",
  projects: "content",
  campaigns: "content",
};

export function cacheGroupFor(queryKey: readonly unknown[]): CacheGroup {
  const head = queryKey[0];
  if (typeof head === "string" && head in GROUP_BY_KEY) return GROUP_BY_KEY[head];
  return "default";
}

export function cachePolicyFor(queryKey: readonly unknown[]): CachePolicy {
  return POLICIES[cacheGroupFor(queryKey)];
}

export const CACHE_POLICY_TABLE: Array<{ group: CacheGroup; staleTime: number; gcTime: number }> =
  (Object.keys(POLICIES) as CacheGroup[]).map((group) => ({ group, ...POLICIES[group] }));
