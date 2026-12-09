import type {
  Asset,
  AssetCatalogEntry,
  AssetCategoryGroup,
  AssetItem,
  AssetPermissions,
  Activity,
  AuthRequestCodeResponse,
  AuthSignupRequest,
  AuthSignupResponse,
  AuthVerifyCodeResponse,
  AuthSession,
  Badge,
  BlockedUser,
  Campaign,
  Community,
  CommunityDetail,
  CommunityImageResponse,
  CreateCommunityRequest,
  CommunityMembers,
  Conversation,
  DirectMessage,
  DmMessagesPage,
  DiscoverResponse,
  ExploreCommunity,
  MentionRecord,
  MentionScope,
  MentionableMember,
  Paginated,
  Post,
  PresenceStatus,
  Project,
  ReactionScope,
  ReactionStreamEvent,
  ReactionSummary,
  ReactionSummaryResponse,
  ReactionUser,
  ReplyPreview,
  School,
  UserSettings,
  UserUpdate,
  DmStartResponse,
  PresenceHeartbeatRequest,
  SessionDevice,
  CommunityNotification,
  CreateCommunityAssetRequest,
  UpdateCommunityAssetRequest,
  CommunityInvite,
  CommunityInvitePreview,
  CreateCommunityInviteRequest,
  UpdateCommunityRequest,
  UpdateCommunityMemberRequest,
  SearchPage,
  SearchSuggested,
  UpcomingEventsPage,
  NewSchoolPage,
  User,
  PublicRank,
  MeRank,
  RankSeen,
  UploadSignRequest,
  UploadSignResponse,
  SetAvatarRequest,
  SetAvatarResponse,
} from '@square/shared';

export type { UploadSignRequest, UploadSignResponse } from '@square/shared';

// PROPOSED: not in backend doc
export interface Profile extends User {
  projects: Project[];
  campaigns: Campaign[];
  badges: Badge[];
  communitiesJoined: number;
  joinedCommunities: Community[];
  relations?: { blocked: boolean; blockedBy: boolean; inCommonCount: number };
  // PROPOSED: not in backend doc
  stats?: { communities: number; badges: number; projects: number };
  // PROPOSED: not in backend doc
  badgePins?: string[];
  // PROPOSED: not in backend doc
  featuredProjectId?: string;
  // PROPOSED: not in backend doc
  mutualAvatars?: { id: string; username: string; rank?: string; avatar?: { id: string; url?: string } }[];
  // PROPOSED: not in backend doc
  presence?: PresenceStatus;
}

export interface ApiClient {
  googleStart(mode: 'login' | 'signup'): Promise<void>;
  googleCallback(params: {
    code?: string;
    state?: string;
    error?: string;
  }): Promise<void>;
  getClientVersion(): Promise<{ minClientVersion: string; latestVersion: string }>;
  requestCode(email: string): Promise<AuthRequestCodeResponse & { retryAfter?: number }>;
  verifyCode(
    email: string,
    code: string
  ): Promise<AuthVerifyCodeResponse & { retryAfter?: number }>;
  signup(data: AuthSignupRequest): Promise<AuthSignupResponse>;
  listSessions(): Promise<AuthSession[]>;
  revokeSession(id: string): Promise<void>;
  logout(): Promise<void>;
  logoutAll(): Promise<void>;
  logoutOtherSessions(): Promise<void>;
  usernameAvailable(username: string): Promise<{ available: boolean }>;
  listSchools(query?: string): Promise<School[]>;
  me(): Promise<User>;
  updateMe(data: UserUpdate): Promise<User>;
  setAvatar(data: SetAvatarRequest): Promise<SetAvatarResponse>;
  getSettings(): Promise<UserSettings>;
  updateSettings(data: Partial<UserSettings>): Promise<UserSettings>;
  listSessionDevices(): Promise<SessionDevice[]>;
  startEmailChange(email: string): Promise<{ ok: true }>;
  verifyEmailChange(code: string): Promise<{ ok: true }>;
  sendFeedback(data: {
    category: 'bug' | 'idea' | 'other';
    message: string;
    screenshotUrl?: string;
  }): Promise<{ ok: true }>;
  deleteAccount(username: string): Promise<{ ok: true }>;
  setCommunityNotification(
    communityId: string,
    value: CommunityNotification
  ): Promise<{ ok: true }>;

  // PROPOSED: not in backend doc
  createCommunity(data: CreateCommunityRequest): Promise<CommunityDetail>;
  uploadCommunityImage(
    id: string,
    kind: 'icon' | 'banner',
    file: File,
    onProgress?: (percent: number) => void
  ): Promise<CommunityImageResponse>;
  // PROPOSED: not in backend doc
  getCommunity(id: string): Promise<CommunityDetail>;
  updateCommunity(id: string, data: UpdateCommunityRequest): Promise<CommunityDetail>;
  updateCommunityMember(id: string, userId: string, data: UpdateCommunityMemberRequest): Promise<{ ok: true }>;
  removeCommunityMember(id: string, userId: string): Promise<{ ok: true }>;
  transferCommunityOwnership(id: string, userId: string): Promise<{ ok: true }>;
  deleteCommunity(id: string): Promise<{ ok: true; scheduledFor: string }>;
  listCommunityInvites(id: string): Promise<{ items: CommunityInvite[] }>;
  createCommunityInvite(id: string, data?: Partial<CreateCommunityInviteRequest>): Promise<{
    id: string;
    code: string;
    expiresAt: string;
    maxUses: number | null;
  }>;
  revokeCommunityInvite(id: string, inviteId: string): Promise<{ ok: true }>;
  previewCommunityInvite(code: string): Promise<CommunityInvitePreview>;
  acceptCommunityInvite(code: string): Promise<{ ok: true }>;
  // PROPOSED: not in backend doc
  joinCommunity(id: string): Promise<{ ok: true }>;
  // PROPOSED: not in backend doc
  leaveCommunity(id: string): Promise<{ ok: true }>;
  // PROPOSED: not in backend doc
  listCommunityMembers(id: string): Promise<CommunityMembers>;
  // PROPOSED: not in backend doc
  myCommunities(): Promise<Community[]>;
  // PROPOSED: not in backend doc
  exploreCommunities(params?: {
    q?: string;
    category?: string;
    sort?: 'top' | 'new';
    school?: string;
    cursor?: string;
  }): Promise<Paginated<ExploreCommunity>>;

  // PROPOSED: not in backend doc
  getAssetCatalog(): Promise<AssetCatalogEntry[]>;
  // PROPOSED: not in backend doc
  listCommunityAssets(communitySlug: string): Promise<AssetCategoryGroup[]>;
  // PROPOSED: not in backend doc
  addAsset(communityId: string, catalogKey: string): Promise<Asset>;
  createCommunityAsset(communityId: string, data: CreateCommunityAssetRequest): Promise<Asset>;
  updateCommunityAsset(assetId: string, data: UpdateCommunityAssetRequest): Promise<Asset>;
  // PROPOSED: not in backend doc
  reorderCommunityAssets(communitySlug: string, assetIds: string[]): Promise<AssetCategoryGroup[]>;
  // PROPOSED: not in backend doc
  deleteAsset(assetId: string): Promise<{ ok: true }>;
  // PROPOSED: not in backend doc
  updateAssetPermissions(assetId: string, permissions: AssetPermissions): Promise<Asset>;
  // PROPOSED: not in backend doc
  markAssetRead(assetId: string): Promise<{ ok: true }>;

  // PROPOSED: not in backend doc
  listPosts(assetId: string, opts?: { cursor?: string; after?: string }): Promise<Paginated<Post>>;
  // PROPOSED: not in backend doc (reply fields)
  createPost(
    assetId: string,
    data: {
      content: string;
      media?: Post['media'];
      replyToId?: string;
      replyPreview?: ReplyPreview;
    }
  ): Promise<Post>;
  // PROPOSED: not in backend doc
  listItems(assetId: string): Promise<AssetItem[]>;
  // PROPOSED: not in backend doc
  createItem(assetId: string, data: Partial<AssetItem>): Promise<AssetItem>;
  // PROPOSED: not in backend doc
  deleteItem(assetId: string, itemId: string): Promise<{ ok: true }>;
  signUpload(data: UploadSignRequest): Promise<UploadSignResponse>;

  // PROPOSED: not in backend doc
  listProjects(assetId: string): Promise<Project[]>;
  // PROPOSED: not in backend doc
  createProject(assetId: string, data: Partial<Project>): Promise<Project>;
  // PROPOSED: not in backend doc
  listCampaigns(assetId: string): Promise<Campaign[]>;
  // PROPOSED: not in backend doc
  getProfile(username: string): Promise<Profile>;

  getPublicRank(username: string): Promise<PublicRank>;
  getMyRank(): Promise<MeRank>;
  markRankSeen(): Promise<RankSeen>;

  // PROPOSED: not in backend doc
  listConversations(): Promise<Conversation[]>;
  // PROPOSED: not in backend doc
  getOrCreateConversation(username: string): Promise<DmStartResponse>;
  // PROPOSED: not in backend doc
  getConversation(id: string): Promise<Conversation>;
  // PROPOSED: not in backend doc
  listMessages(
    conversationId: string,
    opts?: { before?: string; after?: string; limit?: number }
  ): Promise<DmMessagesPage>;
  // PROPOSED: not in backend doc (reply fields)
  sendMessage(
    conversationId: string,
    text: string,
    opts?: { clientMsgId?: string; replyToId?: string; replyPreview?: ReplyPreview }
  ): Promise<DirectMessage>;
  // PROPOSED: not in backend doc
  deleteMessage(conversationId: string, messageId: string): Promise<{ ok: true }>;
  // PROPOSED: not in backend doc
  setMyReaction(
    scope: ReactionScope,
    roomId: string,
    messageId: string,
    emoji: string,
    clientId: string
  ): Promise<ReactionSummaryResponse>;
  removeMyReaction(
    scope: ReactionScope,
    roomId: string,
    messageId: string,
    clientId: string
  ): Promise<ReactionSummaryResponse>;
  // PROPOSED: not in backend doc
  listReactionUsers(
    scope: ReactionScope,
    roomId: string,
    messageId: string,
    emoji: string,
    cursor?: string
  ): Promise<Paginated<ReactionUser>>;
  // PROPOSED: not in backend doc
  subscribeReactionEvents(
    scope: ReactionScope,
    roomId: string,
    listener: (event: ReactionStreamEvent) => void
  ): () => void;
  // PROPOSED: not in backend doc
  listMentions(scope: MentionScope, roomId: string): Promise<MentionRecord[]>;
  // PROPOSED: not in backend doc
  markMentionsSeen(
    scope: MentionScope,
    roomId: string,
    data: { messageIds?: string[]; all?: true },
    options?: { keepalive?: boolean }
  ): Promise<{ ok: true }>;
  // PROPOSED: not in backend doc
  mentionableMembers(
    scope: MentionScope,
    roomId: string,
    params?: { q?: string; cursor?: string; limit?: number }
  ): Promise<Paginated<MentionableMember>>;
  // PROPOSED: not in backend doc
  markRead(conversationId: string): Promise<{ ok: true }>;
  // PROPOSED: not in backend doc
  unreadCount(): Promise<{ unread: number; mentions: number }>;

  // PROPOSED: not in backend doc
  blockUser(username: string): Promise<{ ok: true }>;
  // PROPOSED: not in backend doc
  unblockUser(username: string): Promise<{ ok: true }>;
  // PROPOSED: not in backend doc
  listBlocked(): Promise<BlockedUser[]>;
  // PROPOSED: not in backend doc
  reportUser(username: string, reason: string, note?: string): Promise<{ ok: true }>;

  // PROPOSED: not in backend doc
  search(
    q: string,
    options: { type: 'people' | 'communities'; limit?: number; cursor?: string; signal?: AbortSignal }
  ): Promise<SearchPage>;
  // PROPOSED: not in backend doc
  searchSuggested(): Promise<SearchSuggested>;
  upcomingEvents(limit?: number): Promise<UpcomingEventsPage>;
  newFromSchool(options?: { cursor?: string; limit?: number }): Promise<NewSchoolPage>;
  // PROPOSED: not in backend doc
  getPresence(ids: string[]): Promise<Record<string, PresenceStatus>>;
  heartbeatPresence(active: PresenceHeartbeatRequest['active'], clientId: PresenceHeartbeatRequest['clientId']): Promise<{ ok: true }>;
  // PROPOSED: not in backend doc
  setPresence(mode: 'online' | 'offline'): Promise<{ presence: PresenceStatus }>;
  // PROPOSED: not in backend doc
  recentDms(limit?: number): Promise<Conversation[]>;
  // PROPOSED: not in backend doc
  setConversationMuted(conversationId: string, muted: boolean): Promise<Conversation>;
  // PROPOSED: not in backend doc
  hideConversation(conversationId: string): Promise<{ ok: true }>;

  // PROPOSED: not in backend doc
  discover(): Promise<DiscoverResponse>;
  // PROPOSED: not in backend doc
  dismissPerson(id: string): Promise<{ ok: true }>;
  // PROPOSED: not in backend doc
}
