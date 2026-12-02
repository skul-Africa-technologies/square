import { appConfig } from "../config";
import { mockApi } from "./mock";
import { realApi } from "./real";
import type { ApiClient } from "./types";

const featureByMethod: Record<string, keyof typeof appConfig.mockFeatureFlags> = {
  requestCode: "auth", verifyCode: "auth", signup: "auth", listSessions: "auth", revokeSession: "auth", logout: "auth", logoutAll: "auth", usernameAvailable: "auth", listSchools: "auth",
  me: "profile", updateMe: "profile", getProfile: "profile", getProfileProjects: "profile", getProfileActivity: "profile", getProfileBadges: "profile", sharedCommunities: "profile",
  getSettings: "settings", updateSettings: "settings", listSessionDevices: "settings", startEmailChange: "settings", verifyEmailChange: "settings", deleteAccount: "settings",
  createCommunity: "communities", getCommunity: "communities", joinCommunity: "communities", leaveCommunity: "communities", listCommunityMembers: "communities", myCommunities: "communities", exploreCommunities: "communities", setCommunityNotification: "communities",
  getAssetCatalog: "assets", listCommunityAssets: "assets", addAsset: "assets", reorderCommunityAssets: "assets", deleteAsset: "assets", updateAssetPermissions: "assets", markAssetRead: "assets",
  listPosts: "assets", createPost: "assets", listItems: "assets", createItem: "assets", deleteItem: "assets",
  listProjects: "projects", getProject: "projects", createProject: "projects",
  listMessages: "messages", sendMessage: "messages", deleteMessage: "messages",
  setMyReaction: "reactions", removeMyReaction: "reactions", listReactionUsers: "reactions",
  listMentions: "mentions", markMentionsSeen: "mentions", mentionableMembers: "mentions", unreadCount: "mentions",
  listConversations: "dms", getOrCreateConversation: "dms", getConversation: "dms", recentDms: "dms", setConversationMuted: "dms", hideConversation: "dms",
  getPresence: "dms", setPresence: "dms", markRead: "dms",
  search: "search", searchSuggested: "search",
  discover: "discover", dismissPerson: "discover", homeFeed: "discover",
  listNotifications: "notifications", markNotificationsRead: "notifications",
  listEvents: "events", getEvent: "events", createEvent: "events", joinEvent: "events", leaveEvent: "events",
  getPublicRank: "ranks", getMyRank: "ranks", markRankSeen: "ranks",
  blockUser: "moderation", unblockUser: "moderation", listBlocked: "moderation", reportUser: "moderation",
  signUpload: "media", sendFeedback: "settings",
};

export const api: ApiClient = new Proxy({} as ApiClient, {
  get(_target, prop: string | symbol) {
    if (typeof prop !== "string") return undefined;
    const feature = featureByMethod[prop];
    const source = feature ? (appConfig.mockFeatureFlags[feature] ? mockApi : realApi) : (appConfig.useMock ? mockApi : realApi);
    const value = (source as unknown as Record<string, unknown>)[prop];
    return typeof value === "function" ? value.bind(source) : value;
  },
});
export type { ApiClient };
