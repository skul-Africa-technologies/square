import { appConfig } from '../config';
import { realApi } from './real';
import type { ApiClient } from './types';

const featureByMethod: Record<string, keyof typeof appConfig.mockFeatureFlags> = {
  googleStart: 'auth',
  googleCallback: 'auth',
  requestCode: 'auth',
  verifyCode: 'auth',
  signup: 'auth',
  listSessions: 'auth',
  revokeSession: 'auth',
  logout: 'auth',
  logoutAll: 'auth',
  logoutOtherSessions: 'auth',
  usernameAvailable: 'auth',
  listSchools: 'auth',
  me: 'profile',
  updateMe: 'profile',
  getAvatarCatalog: 'profile',
  getProfile: 'profile',
  getProfileProjects: 'profile',
  getProfileActivity: 'profile',
  getProfileBadges: 'profile',
  sharedCommunities: 'profile',
  getSettings: 'settings',
  updateSettings: 'settings',
  listSessionDevices: 'settings',
  startEmailChange: 'settings',
  verifyEmailChange: 'settings',
  deleteAccount: 'settings',
  createCommunity: 'communities',
  uploadCommunityImage: 'communities',
  getCommunity: 'communities',
  joinCommunity: 'communities',
  leaveCommunity: 'communities',
  listCommunityMembers: 'communities',
  myCommunities: 'communities',
  exploreCommunities: 'communities',
  setCommunityNotification: 'communities',
  getAssetCatalog: 'assets',
  listCommunityAssets: 'assets',
  addAsset: 'assets',
  reorderCommunityAssets: 'assets',
  deleteAsset: 'assets',
  updateAssetPermissions: 'assets',
  markAssetRead: 'assets',
  listPosts: 'assets',
  createPost: 'assets',
  listItems: 'assets',
  createItem: 'assets',
  deleteItem: 'assets',
  listProjects: 'projects',
  getProject: 'projects',
  createProject: 'projects',
  listMessages: 'messages',
  sendMessage: 'messages',
  deleteMessage: 'messages',
  setMyReaction: 'reactions',
  removeMyReaction: 'reactions',
  listReactionUsers: 'reactions',
  listMentions: 'mentions',
  markMentionsSeen: 'mentions',
  mentionableMembers: 'mentions',
  unreadCount: 'unread',
  unreadSummary: 'unread',
  listConversations: 'dms',
  getOrCreateConversation: 'dms',
  getConversation: 'dms',
  recentDms: 'dms',
  setConversationMuted: 'dms',
  hideConversation: 'dms',
  getPresence: 'dms',
  setPresence: 'dms',
  heartbeatPresence: 'dms',
  markRead: 'dms',
  search: 'search',
  searchSuggested: 'search',
  newFromSchool: 'discover',
  upcomingEvents: 'events',
  discover: 'discover',
  dismissPerson: 'discover',
  homeFeed: 'discover',
  listNotifications: 'notifications',
  markNotificationsRead: 'notifications',
  listEvents: 'events',
  getEvent: 'events',
  createEvent: 'events',
  joinEvent: 'events',
  leaveEvent: 'events',
  getPublicRank: 'ranks',
  getMyRank: 'ranks',
  markRankSeen: 'ranks',
  blockUser: 'moderation',
  unblockUser: 'moderation',
  listBlocked: 'moderation',
  reportUser: 'moderation',
  signUpload: 'media',
  sendFeedback: 'settings',
};

function featureForCall(
  method: string,
  args: unknown[]
): keyof typeof appConfig.mockFeatureFlags | undefined {
  if (
    method === 'signUpload' &&
    args[0] &&
    typeof args[0] === 'object' &&
    'kind' in args[0] &&
    args[0].kind === 'avatar'
  ) {
    return 'profile';
  }
  return featureByMethod[method];
}

async function selectedApi(
  feature: keyof typeof appConfig.mockFeatureFlags | undefined
): Promise<ApiClient> {
  const shouldMock = feature ? appConfig.mockFeatureFlags[feature] : appConfig.useMock;
  if (!shouldMock || process.env.NODE_ENV === 'production') return realApi;
  const { mockApi } = await import('./mock');
  return mockApi;
}

export const api: ApiClient = new Proxy({} as ApiClient, {
  get(_target, prop: string | symbol) {
    if (typeof prop !== 'string') return undefined;
    if (prop === 'subscribeReactionEvents') {
      return (...args: Parameters<ApiClient['subscribeReactionEvents']>) => {
        let unsubscribe: (() => void) | undefined;
        let cancelled = false;
        void selectedApi(featureForCall(prop, args)).then((client) => {
          if (!cancelled) unsubscribe = client.subscribeReactionEvents(...args);
        });
        return () => {
          cancelled = true;
          unsubscribe?.();
        };
      };
    }
    return (...args: unknown[]) =>
      selectedApi(featureForCall(prop, args)).then((client) => {
        const method = Reflect.get(client, prop) as unknown;
        if (typeof method !== 'function')
          throw new Error(`API method "${prop}" is not implemented`);
        return Reflect.apply(method, client, args);
      });
  },
});
export type { ApiClient };
