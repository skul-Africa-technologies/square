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
  AssetCardPermissions,
  CardAttachment,
  CardTone,
  CardArt,
} from '@square/shared';
import { assetCardPermissionsSchema, stagedAttachmentSchema } from '@square/shared';

export type { UploadSignRequest, UploadSignResponse } from '@square/shared';
export { assetCardPermissionsSchema, stagedAttachmentSchema } from '@square/shared';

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

export type ClusterRuleCategory = "conduct" | "content" | "promotion" | "safety" | "other";

export type ClusterRuleSeverity = "low" | "medium" | "high";
export type ClusterEnforcementType = "manual" | "rate" | "repeat" | "links" | "mentions";
export type ClusterActionMode = "block" | "flag" | "auto";
export type ClusterLadderAction = "reminder" | "warning" | "hide" | "restrict" | "flag";

export interface ClusterLadderStep {
  count: number;
  action: ClusterLadderAction;
  durationHours?: number;
  message?: string;
}

export interface ClusterEnforcementConfig {
  max?: number;
  windowSeconds?: number;
  windowMinutes?: number;
  mode?: "no_links" | "allow" | "block";
  domains?: string[];
  newMemberDays?: number;
}

export interface ClusterRule {
  id: string;
  communityId: string;
  title: string;
  description: string;
  category: ClusterRuleCategory;
  position: number;
  status: "active" | "archived";
  version: number;
  severity: ClusterRuleSeverity;
  enforcementType: ClusterEnforcementType;
  enforcementConfig: ClusterEnforcementConfig;
  actionMode: ClusterActionMode;
  ladderSteps: ClusterLadderStep[] | null;
  ladderWindowDays: number | null;
  severityJumpStep: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClusterRuleInput {
  title: string;
  description: string;
  category: ClusterRuleCategory;
  notifyMembers?: boolean;
  severity?: ClusterRuleSeverity;
  enforcementType?: ClusterEnforcementType;
  enforcementConfig?: ClusterEnforcementConfig;
  actionMode?: ClusterActionMode;
  ladderSteps?: ClusterLadderStep[];
  ladderWindowDays?: number;
  severityJumpStep?: number;
}

export interface ClusterLadder {
  windowDays: number;
  steps: ClusterLadderStep[];
}

export interface ClusterViolation {
  id: string;
  status: "suspected" | "reported" | "confirmed" | "dismissed" | "reversed";
  detectionMethod: "manual" | "automatic";
  createdAt: string;
  activityKind: "message" | "member";
  activityRef: string | null;
  ruleVersion: number | null;
  member: { id: string; username: string };
  rule: { title: string; category: ClusterRuleCategory; severity: ClusterRuleSeverity } | null;
  appealId: string | null;
  appealStatus: string | null;
}

export interface ClusterModerationOverview {
  openReports: number;
  pendingReviews: number;
  confirmedViolations: number;
  activeRestrictions: number;
  openAppeals: number;
  recentActions: number;
  latestActions: Array<{
    id: string;
    action: string;
    reason: string;
    targetUsername: string | null;
    actorUsername: string;
    createdAt: string;
  }>;
}

export interface ClusterAppealSummary {
  id: string;
  status: "submitted" | "under_review" | "accepted" | "rejected" | "withdrawn";
  reason: string;
  createdAt: string;
  decidedAt: string | null;
  member: { id: string; username: string };
  action: { id: string; action: string; reason: string; actorId: string; actorUsername: string };
  reviewer: { id: string; username: string } | null;
  canReview: boolean;
}

export interface ClusterAppealCase extends ClusterAppealSummary {
  supportingText: string;
  decisionExplanation: string | null;
  action: { id: string; action: string; reason: string; actorId: string; actorUsername: string; createdAt: string; expiresAt: string | null };
  rule: { id: string; title: string; version: number | null; severity: string | null } | null;
  evidence: Record<string, unknown>;
  history: Array<{ id: string; action: string; reason: string; createdAt: string; expiresAt: string | null; actorUsername: string }>;
  violations: Array<{ id: string; status: string; detectionMethod: string; createdAt: string; ruleTitle: string | null; severity: string | null; ruleVersion: number | null }>;
  reviewBlockedReason: string | null;
}

export interface ClusterMemberAppeal {
  sanction: {
    id: string;
    action: string;
    reason: string;
    communityName: string;
    communitySlug: string | null;
    ruleTitle: string | null;
    ruleVersion: number | null;
    createdAt: string | null;
    expiresAt: string | null;
    revokedAt: string | null;
    appealableUntil: string | null;
  };
  appeal: {
    id: string;
    status: string;
    reason: string;
    supportingText: string;
    decisionExplanation: string | null;
    createdAt: string | null;
    decidedAt: string | null;
  } | null;
}

export interface ClusterRulesResponse {
  items: ClusterRule[];
  canManage: boolean;
  role: "owner" | "admin" | "member" | null;
  agreementRequired: boolean;
  rulesVersion: number;
  acknowledged: boolean;
}

export interface ClusterReportInput {
  targetKind: "message" | "user";
  targetId: string;
  reason: "spam" | "harassment" | "scam" | "off_topic" | "inappropriate" | "other";
  note?: string;
  ruleId?: string;
}

export interface ClusterReportSummary {
  id: string;
  targetKind: string;
  targetId: string;
  reportedUserId: string | null;
  reportedUsername: string | null;
  reasons: string[];
  reportCount: number;
  ruleId: string | null;
  ruleTitle: string | null;
  ruleVersion: number | null;
  status: string;
  note: string;
  createdAt: string;
}

export interface ClusterReportCase {
  id: string;
  targetKind: string;
  targetId: string;
  reason: string;
  note: string;
  status: string;
  createdAt: string;
  reportedUser: { id: string; username: string } | null;
  reporter: { id: string; username: string } | null;
  rule: { id: string; title: string; version: number } | null;
  snapshot: {
    messageId?: string;
    text?: string;
    authorUsername?: string;
    assetName?: string;
    createdAt?: string;
  };
  context: Array<{ id: string; authorUsername: string; text: string; createdAt: string; seq: number }>;
  history: Array<{ id: string; action: string; reason: string; createdAt: string; expiresAt: string | null; actorUsername: string }>;
}

export interface ClusterModerationAction {
  action: "dismiss" | "hide" | "warn" | "restrict" | "remove" | "ban";
  reason?: string;
  durationHours?: number;
  idempotencyKey?: string;
}

export interface ActiveClusterRestriction {
  restriction: "timeout" | "banned";
  expiresAt: string | null;
  reason: string;
  actionId: string | null;
}

export interface ClusterRestriction extends ActiveClusterRestriction {
  userId: string;
  username: string;
  createdAt: string;
  createdByUsername: string | null;
}

export interface ClusterAuditEntry {
  id: string;
  action: string;
  targetKind: string | null;
  targetId: string | null;
  actorUsername: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ClusterNotice {
  id: string;
  communityId: string | null;
  kind: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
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
  getAvatarCatalog(): Promise<Array<Record<string, unknown>>>;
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
  setCommunityAllNotification(communityId: string, notifyAll: boolean): Promise<{ ok: true }>;
  cardPermissions(assetId: string): Promise<AssetCardPermissions>;
  uploadCardAttachment(file: File, onProgress?: (percent: number) => void): Promise<CardAttachment>;
  createCard(
    assetId: string,
    data: { tone: CardTone; title: string; body: string; attachmentIds?: string[]; clientMsgId?: string; art?: CardArt | null; icon?: string | null; ctaLabel?: string | null; ctaUrl?: string | null }
  ): Promise<Post>;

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
  joinCommunity(id: string, acceptRulesVersion?: number): Promise<{ ok: true; membership?: { role: string; status: string } | null; memberCount?: number }>;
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
  unreadSummary(): Promise<{ dm: { unread: number; mentions: number }; assets: { assetId: string; communityId: string; unread: number; mentions: number }[] }>;

  // PROPOSED: not in backend doc
  listPosts(assetId: string, opts?: { cursor?: string; after?: string }): Promise<Paginated<Post>>;
  // PROPOSED: not in backend doc
  listEvents(assetId: string): Promise<{ items: Record<string, unknown>[]; page: { next: string | null; prev: string | null } }>;
  createEvent(assetId: string, data: { title: string; startsAt: string; endsAt?: string; timezone?: string; place?: string; onlineUrl?: string; description?: string }): Promise<{ id: string; title: string; startsAt: string }>;
  updateEvent(eventId: string, data: { title?: string; startsAt?: string; endsAt?: string; timezone?: string; place?: string; onlineUrl?: string; description?: string }): Promise<{ ok: true }>;
  cancelEvent(eventId: string): Promise<{ ok: true }>;
  deleteEvent(eventId: string): Promise<{ ok: true }>;
  rsvpEvent(eventId: string, state: "going" | "interested" | "not_going"): Promise<{ ok: true }>;
  // PROPOSED: not in backend doc (reply fields)
  createPost(
    assetId: string,
    data: {
      content: string;
      media?: Post['media'];
      mediaIds?: string[];
      replyToId?: string;
      replyPreview?: ReplyPreview;
      clientMsgId?: string;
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

  // Cluster rules and moderation
  listClusterRules(slug: string): Promise<ClusterRulesResponse>;
  createClusterRule(slug: string, data: ClusterRuleInput): Promise<ClusterRule>;
  updateClusterRule(slug: string, ruleId: string, data: ClusterRuleInput): Promise<ClusterRule>;
  archiveClusterRule(slug: string, ruleId: string): Promise<ClusterRule>;
  restoreClusterRule(slug: string, ruleId: string): Promise<ClusterRule>;
  reorderClusterRules(slug: string, ids: string[]): Promise<{ ok: true }>;
  agreeClusterRules(slug: string, version: number): Promise<{ ok: true; rulesVersion: number }>;
  updateClusterRulesSettings(slug: string, rulesRequired: boolean): Promise<{ ok: true }>;
  reportClusterTarget(slug: string, data: ClusterReportInput): Promise<{ id: string; duplicate: boolean }>;
  reportToSquare(slug: string, data: { reason: string; note?: string; targetKind?: "message" | "user" | "cluster"; targetId?: string }): Promise<{ id: string; ok: true }>;
  listClusterReports(slug: string, status: "open" | "handled"): Promise<{ items: ClusterReportSummary[]; nextCursor: string | null }>;
  getClusterReport(slug: string, reportId: string): Promise<ClusterReportCase>;
  actOnClusterReport(slug: string, reportId: string, data: ClusterModerationAction): Promise<{ ok: true; action: string | null; duplicate: boolean; expiresAt?: string | null }>;
  listClusterRestrictions(slug: string): Promise<{ items: ClusterRestriction[] }>;
  revokeClusterRestriction(slug: string, userId: string, kind: "timeout" | "banned"): Promise<{ ok: true }>;
  getMyClusterRestriction(slug: string): Promise<{ restriction: ActiveClusterRestriction | null }>;
  listClusterAudit(slug: string, cursor?: string): Promise<{ items: ClusterAuditEntry[]; nextCursor: string | null }>;
  listNotices(): Promise<{ items: ClusterNotice[] }>;
  readNotice(id: string): Promise<{ ok: true }>;
  getClusterModerationOverview(slug: string): Promise<ClusterModerationOverview>;
  listClusterViolations(slug: string, filters?: { status?: string; severity?: string; detection?: string; cursor?: string }): Promise<{ items: ClusterViolation[]; nextCursor: string | null }>;
  listClusterAppeals(slug: string, status: "open" | "decided" | "all", cursor?: string): Promise<{ items: ClusterAppealSummary[]; nextCursor: string | null }>;
  getClusterAppeal(slug: string, appealId: string): Promise<ClusterAppealCase>;
  claimClusterAppeal(slug: string, appealId: string): Promise<{ ok: true; status: string }>;
  decideClusterAppeal(slug: string, appealId: string, data: { decision: "accept" | "reject"; explanation: string; idempotencyKey?: string }): Promise<{ duplicate: boolean; status: string; explanation: string }>;
  getClusterLadder(slug: string): Promise<ClusterLadder>;
  updateClusterLadder(slug: string, data: ClusterLadder & { notifyMembers?: boolean }): Promise<ClusterLadder>;
  getMyClusterAppeal(actionId: string): Promise<ClusterMemberAppeal>;
  submitClusterAppeal(actionId: string, data: { reason: string; supportingText?: string }): Promise<{ id: string; status: string }>;
  withdrawClusterAppeal(appealId: string): Promise<{ ok: true; status: string }>;
  // PROPOSED: not in backend doc
}
