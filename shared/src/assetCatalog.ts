import type { AssetCatalogEntry, AssetCategory } from "./types";

const ALL = ["owner", "admin", "member"] as const;
const ADMINS = ["owner", "admin"] as const;

const perms = (
  canRead: readonly ("owner" | "admin" | "member")[],
  canPost: readonly ("owner" | "admin" | "member")[] = canRead,
  canPin: readonly ("owner" | "admin" | "member")[] = ADMINS,
) => ({
  canRead: [...canRead] as ("owner" | "admin" | "member")[],
  canPost: [...canPost] as ("owner" | "admin" | "member")[],
  canPin: [...canPin] as ("owner" | "admin" | "member")[],
});

export const ASSET_CATEGORY_ORDER: AssetCategory[] = ["Information", "Community", "Resources", "Build"];

/** The six assets every community is created with. They cannot be deleted. */
export const DEFAULT_ASSETS: AssetCatalogEntry[] = [
  { key: "announcements", name: "announcements", description: "Official updates from the owners and admins.", kind: "feed", category: "Information", permissions: perms(ALL, ADMINS), unique: true, isDefault: true },
  { key: "guidelines", name: "guidelines", description: "The rules and expectations for this community.", kind: "rules", category: "Information", permissions: perms(ALL, ADMINS), unique: true, isDefault: true },
  { key: "events", name: "events", description: "Meetups, workshops, and dates to remember.", kind: "events", category: "Information", permissions: perms(ALL, ADMINS), unique: true, isDefault: true },
  { key: "general", name: "general", description: "The main conversation for everyone in the community.", kind: "chat", category: "Community", permissions: perms(ALL), unique: true, isDefault: true },
  { key: "tickets", name: "tickets", description: "Get help from community admins.", kind: "chat", category: "Community", permissions: perms(ALL, ADMINS), unique: true, isDefault: true },
  { key: "support", name: "support", description: "Ask questions and get help from admins.", kind: "chat", category: "Community", permissions: perms(ALL, ADMINS), unique: true, isDefault: true },
];

/** Optional suggestions offered in the Add an asset dialog. One instance per entry per community. */
export const ASSET_CATALOG: AssetCatalogEntry[] = [
  { key: "introductions", name: "introductions", description: "Say hello and meet the community.", kind: "chat", category: "Community", permissions: perms(ALL), unique: true },
  { key: "off-topic", name: "off-topic", description: "Everything that is not on topic.", kind: "chat", category: "Community", permissions: perms(ALL), unique: true },
  { key: "showcase", name: "showcase", description: "Share what you built.", kind: "feed", category: "Community", permissions: perms(ALL), unique: true },
  { key: "resources", name: "resources", description: "Links, guides, and tools worth keeping.", kind: "list", category: "Resources", permissions: perms(ALL), unique: true },
  { key: "opportunities", name: "opportunities", description: "Internships, grants and jobs with deadlines.", kind: "list", category: "Resources", permissions: perms(ALL), unique: true },
  { key: "feedback", name: "feedback", description: "Get feedback on work in progress.", kind: "feed", category: "Community", permissions: perms(ALL), unique: true },
  { key: "projects", name: "projects", description: "Ideas, builds and launches with teams.", kind: "board", category: "Build", permissions: perms(ALL), unique: true },
  { key: "campaigns", name: "campaigns", description: "Community campaigns with tasks and a leaderboard.", kind: "campaigns", category: "Build", permissions: perms(ADMINS), unique: true },
  { key: "hackathons", name: "hackathons", description: "Run and track hackathon projects.", kind: "board", category: "Build", permissions: perms(ADMINS), unique: true },
  { key: "mods-only", name: "admins-only", description: "Private space for owners and admins.", kind: "chat", category: "Community", permissions: perms(ADMINS), unique: true, hiddenFromMembers: true },
];

export const FULL_CATALOG: AssetCatalogEntry[] = [...DEFAULT_ASSETS, ...ASSET_CATALOG];
const catalogByKey = new Map(FULL_CATALOG.map((entry) => [entry.key, entry]));

export function getAssetCatalogEntry(key: string | undefined): AssetCatalogEntry | undefined {
  return key ? catalogByKey.get(key) : undefined;
}

export const ADD_ASSET_ROLES = ["owner", "admin"] as const;
export const ALLOW_CUSTOM_ASSETS = false;
