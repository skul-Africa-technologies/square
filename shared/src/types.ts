import type { z } from "zod";
import type {
  authRequestCodeResponseSchema,
  authSessionSchema,
  authSignupRequestSchema,
  authSignupResponseSchema,
  assetCategorySchema,
  assetKindSchema,
  assetPermissionsSchema,
  assetSchema,
  authUserSchema,
  avatarReferenceSchema,
  communityDetailSchema,
  communityImageResponseSchema,
  communityMemberSchema,
  communityMembersSchema,
  communityInviteSchema,
  communityInvitePreviewSchema,
  communityRoleSchema,
  communitySchema,
  createCommunityAssetRequestSchema,
  createCommunityInviteRequestSchema,
  createCommunityRequestSchema,
  transferCommunityOwnershipRequestSchema,
  setAvatarRequestSchema,
  setAvatarResponseSchema,
  updateAssetPermissionsRequestSchema,
  updateCommunityMemberRequestSchema,
  updateCommunityRequestSchema,
  updateCommunityAssetRequestSchema,
  authVerifyCodeResponseSchema,
  dmConversationsResponseSchema,
  dmStartRequestSchema,
  dmStartResponseSchema,
  searchPageSchema,
  searchQuerySchema,
  searchSuggestedSchema,
  upcomingEventsQuerySchema,
  upcomingEventsPageSchema,
  newSchoolPageSchema,
  presenceHeartbeatRequestSchema,
  mentionRecordSchema,
  mentionScopeSchema,
  mentionableMemberSchema,
  cardAttachmentSchema,
  cardArtSchema,
  cardIconSchema,
  cardSchema,
  cardToneSchema,
  assetCardPermissionsSchema,
  reactionResyncEventSchema,
  reactionScopeSchema,
  reactionStreamEventSchema,
  reactionSummaryResponseSchema,
  reactionSummarySchema,
  reactionUpdatedEventSchema,
  reactionUserSchema,
  schoolSchema,
  userSchema,
  userUpdateSchema,
  unreadSummarySchema,
  uploadSignRequestSchema,
  uploadSignResponseSchema,
} from "./schemas";

export type Role = z.infer<typeof communityRoleSchema>;
export type AssetKind = z.infer<typeof assetKindSchema>;
export type AssetCategory = z.infer<typeof assetCategorySchema>;
export type PresenceStatus = "online" | "offline";

export type School = z.infer<typeof schoolSchema>;
export type UploadSignRequest = z.infer<typeof uploadSignRequestSchema>;
export type UploadSignResponse = z.infer<typeof uploadSignResponseSchema>;
export type User = z.infer<typeof userSchema>;
export type UserUpdate = z.infer<typeof userUpdateSchema>;
export type AuthUser = z.infer<typeof authUserSchema>;
export type AvatarReference = z.infer<typeof avatarReferenceSchema>;
export type SetAvatarRequest = z.infer<typeof setAvatarRequestSchema>;
export type SetAvatarResponse = z.infer<typeof setAvatarResponseSchema>;

export interface PublicUserSummary {
  id: string;
  username: string;
  rank: string;
  avatar?: AvatarReference;
}

export type Community = z.infer<typeof communitySchema>;
export type AssetPermissions = z.infer<typeof assetPermissionsSchema>;
export type Asset = z.infer<typeof assetSchema>;
export type CommunityImageResponse = z.infer<typeof communityImageResponseSchema>;
export type CreateCommunityRequest = z.infer<typeof createCommunityRequestSchema>;
export type UpdateCommunityRequest = z.infer<typeof updateCommunityRequestSchema>;
export type TransferCommunityOwnershipRequest = z.infer<typeof transferCommunityOwnershipRequestSchema>;
export type UpdateCommunityMemberRequest = z.infer<typeof updateCommunityMemberRequestSchema>;
export type CreateCommunityInviteRequest = z.infer<typeof createCommunityInviteRequestSchema>;
export type CommunityInvite = z.infer<typeof communityInviteSchema>;
export type CommunityInvitePreview = z.infer<typeof communityInvitePreviewSchema>;
export type CreateCommunityAssetRequest = z.infer<typeof createCommunityAssetRequestSchema>;
export type UpdateCommunityAssetRequest = z.infer<typeof updateCommunityAssetRequestSchema>;

// PROPOSED: not in backend doc
export interface AssetCatalogEntry {
  key: string;
  name: string;
  description: string;
  kind: AssetKind;
  category: AssetCategory;
  permissions: AssetPermissions;
  unique: boolean;
  isDefault?: boolean;
  hiddenFromMembers?: boolean;
}

export interface AssetCategoryGroup {
  category: AssetCategory;
  assets: Asset[];
}

// PROPOSED: not in backend doc
export type CommunityMember = z.infer<typeof communityMemberSchema>;

// PROPOSED: not in backend doc
export type CommunityMembers = z.infer<typeof communityMembersSchema>;

export type UpdateAssetPermissionsRequest = z.infer<typeof updateAssetPermissionsRequestSchema>;

// PROPOSED: not in backend doc
export type CommunityDetail = z.infer<typeof communityDetailSchema>;

// PROPOSED: not in backend doc
export interface ReplyPreview {
  id: string;
  kind?: "message" | "card";
  authorUsername: string;
  rank?: string;
  authorAvatar?: AvatarReference;
  icon?: string | null;
  snippet: string;
  deleted?: boolean;
}

export type ReactionScope = z.infer<typeof reactionScopeSchema>;
export type MentionScope = z.infer<typeof mentionScopeSchema>;
export type MentionRecord = z.infer<typeof mentionRecordSchema>;
export type MentionableMember = z.infer<typeof mentionableMemberSchema>;
export type ReactionSummary = z.infer<typeof reactionSummarySchema>;
export type ReactionSummaryResponse = z.infer<typeof reactionSummaryResponseSchema>;
export type ReactionUser = z.infer<typeof reactionUserSchema>;
export type ReactionUpdatedEvent = z.infer<typeof reactionUpdatedEventSchema>;
export type ReactionResyncEvent = z.infer<typeof reactionResyncEventSchema>;
export type ReactionStreamEvent = z.infer<typeof reactionStreamEventSchema>;
export type UnreadSummary = z.infer<typeof unreadSummarySchema>;

export type CardTone = z.infer<typeof cardToneSchema>;
export type CardArt = z.infer<typeof cardArtSchema>;
export type CardIcon = z.infer<typeof cardIconSchema>;
export type CardAttachment = z.infer<typeof cardAttachmentSchema>;
export type NotificationCard = z.infer<typeof cardSchema>;
export type AssetCardPermissions = z.infer<typeof assetCardPermissionsSchema>;

export interface Post {
  id: string;
  assetId: string;
  authorId: string;
  authorUsername?: string;
  authorAvatar?: AvatarReference;
  rank?: string;
  content: string;
  createdAt: string;
  pinned?: boolean;
  media?: { id: string; url: string; type: "image" | "video" }[];
  communityId?: string;
  communityName?: string;
  communitySlug?: string;
  assetName?: string;
  assetSlug?: string;
  // PROPOSED: not in backend doc
  replyToId?: string;
  // PROPOSED: not in backend doc
  replyPreview?: ReplyPreview;
  deleted?: boolean;
  reactions?: ReactionSummary[];
  mentionedUserIds?: string[];
  kind?: "message" | "card";
  card?: NotificationCard;
  mentionsAll?: boolean;
  attachments?: CardAttachment[];
  cardPermissions?: AssetCardPermissions;
}

// PROPOSED: not in backend doc
export interface AssetItem {
  id: string;
  assetId: string;
  title: string;
  description?: string;
  date?: string;
  place?: string;
  link?: string;
  pinned?: boolean;
  createdAt: string;
  createdBy?: string;
}

export interface Project {
  id: string;
  assetId: string;
  communityId?: string;
  title: string;
  status: "idea" | "building" | "launched";
  description: string;
  needs?: string[];
  teamCount: number;
  team: { id: string; username: string; rank?: string; avatar?: AvatarReference }[];
  milestones: { id: string; text: string; done: boolean }[];
  rolesNeeded: string[];
  updates: { id: string; text: string; createdAt: string }[];
  shippedRecord?: string;
}

export interface CampaignTask {
  id: string;
  title: string;
  points?: number;
  badgeReward?: string;
  done?: boolean;
}

// PROPOSED: not in backend doc
export interface Activity {
  id: string;
  type: "badge" | "community" | "project" | "campaign";
  actorUsername: string;
  text: string;
  createdAt: string;
  badge?: string;
  community?: string;
  project?: string;
  campaign?: string;
}

export interface Campaign {
  id: string;
  assetId: string;
  title: string;
  goal: string;
  endsAt: string;
  target: number;
  joined: number;
  tasks: CampaignTask[];
  leaderboard: { rank: number; userId: string; username: string; points: number }[];
  pinned?: boolean;
  status: "active" | "ended";
  resultsSummary?: string;
}

export interface Badge { id: string; name: string; icon?: string; earnedAt?: string; rarity?: "common" | "uncommon" | "rare" | "legendary" }

export interface DirectMessage {
  id: string;
  conversationId: string;
  senderId: string;
  authorUsername?: string;
  rank?: string;
  authorAvatar?: AvatarReference;
  clientMsgId?: string;
  sender?: {
    id: string;
    username: string;
    rank: string;
    avatar?: AvatarReference;
  };
  text: string;
  createdAt: string;
  status?: "sending" | "sent" | "failed" | "seen";
  deleted?: boolean;
  // PROPOSED: not in backend doc
  replyToId?: string;
  // PROPOSED: not in backend doc
  replyPreview?: ReplyPreview;
  reactions?: ReactionSummary[];
  mentionedUserIds?: string[];
}

export interface DmMessagesPage {
  items: DirectMessage[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface Conversation {
  id: string;
  participant: { id: string; username: string; rank?: string; avatar?: AvatarReference };
  lastMessage?: string;
  lastMessageAt?: string;
  unreadCount: number;
  blocked?: boolean;
  // PROPOSED: not in backend doc
  lastMessagePreview?: string;
  // PROPOSED: not in backend doc
  presence?: PresenceStatus;
  // PROPOSED: not in backend doc
  otherUserId?: string;
  // PROPOSED: not in backend doc
  muted?: boolean;
  // PROPOSED: not in backend doc
  mentions?: number;
}
export type DmConversationListResponse = z.infer<typeof dmConversationsResponseSchema>;
export type DmStartRequest = z.infer<typeof dmStartRequestSchema>;
export type DmStartResponse = z.infer<typeof dmStartResponseSchema>;
export type PresenceHeartbeatRequest = z.infer<typeof presenceHeartbeatRequestSchema>;
export type SearchQuery = z.infer<typeof searchQuerySchema>;
export type SearchPage = z.infer<typeof searchPageSchema>;
export type SearchSuggested = z.infer<typeof searchSuggestedSchema>;
export type UpcomingEventsPage = z.infer<typeof upcomingEventsPageSchema>;
export type UpcomingEventsQuery = z.infer<typeof upcomingEventsQuerySchema>;
export type NewSchoolPage = z.infer<typeof newSchoolPageSchema>;

// PROPOSED: not in backend doc
export type CommunityRelation = "none" | "member";
// PROPOSED: not in backend doc
export interface ExploreCommunity extends Community {
  relation: CommunityRelation;
}
// PROPOSED: not in backend doc
export type SearchResult =
  | { kind: "person"; id: string; username: string; rank?: string; schoolName?: string; sharedCommunities?: number; canMessage?: boolean; presence?: PresenceStatus; avatar?: AvatarReference }
  | { kind: "dm"; id: string; username: string; rank?: string; preview?: string; presence?: PresenceStatus; avatar?: AvatarReference }
  | { kind: "community"; id: string; name: string; slug: string; blurb?: string; memberCount?: number; category?: string; joined?: boolean; avatar?: string };
// PROPOSED: not in backend doc
export interface SearchResults { people: SearchResult[]; dms: SearchResult[]; communities: SearchResult[] }
// PROPOSED: not in backend doc

export interface BlockedUser { id: string; username: string; rank?: string }

export interface ApiError {
  code: string;
  message: string;
  field?: string;
  details?: { rankRequired?: string };
}
export interface Paginated<T> { items: T[]; nextCursor?: string | null }

export type AuthRequestCodeResponse = z.infer<typeof authRequestCodeResponseSchema>;
export type AuthSession = z.infer<typeof authSessionSchema>;
export type AuthVerifyCodeResponse = z.infer<typeof authVerifyCodeResponseSchema>;
export type AuthSignupRequest = z.infer<typeof authSignupRequestSchema>;
export type AuthSignupResponse = z.infer<typeof authSignupResponseSchema>;

// PROPOSED: not in backend doc
export interface DiscoverSection {
  id: string;
  items: any[];
}

// PROPOSED: not in backend doc
export interface DiscoverResponse {
  sections: DiscoverSection[];
}

// PROPOSED: not in backend doc
export interface DiscoverCommunity {
  id: string;
  name: string;
  slug: string;
  blurb: string;
  memberCount: number;
  onlineCount?: number;
  category: string;
  bannerUrl?: string;
  avatar?: string;
  isPublic: boolean;
}

// PROPOSED: not in backend doc
export interface DiscoverPerson {
  id: string;
  username: string;
  rank?: string;
  displayName?: string;
  avatar?: AvatarReference;
  schoolName?: string;
  sharedCommunities: number;
  sharedInterests: string[];
  interests: string[];
  canMessage: boolean;
}

// PROPOSED: not in backend doc
export interface DiscoverBirthday {
  id: string;
  username: string;
  rank?: string;
  displayName?: string;
  avatar?: AvatarReference;
  isCurrentUser?: boolean;
}

// PROPOSED: not in backend doc
export interface DiscoverEvent {
  id: string;
  title: string;
  communityName: string;
  communitySlug: string;
  date: string;
  time?: string;
  place?: string;
}

// PROPOSED: not in backend doc
export interface DiscoverStudent {
  id: string;
  username: string;
  rank?: string;
  displayName?: string;
  avatar?: AvatarReference;
}

// PROPOSED: settings redesign
export type DmPolicy = "communities" | "everyone" | "none";
export type CommunityNotification = "all" | "mentions" | "muted";
export interface NotificationSettings {
  directMessages: boolean;
  mentions: boolean;
  replies: boolean;
  eventReminders: boolean;
  communityAnnouncements: boolean;
  birthdays: boolean;
  reactions: boolean;
  inApp: boolean;
  email: boolean;
}
export interface UserSettings {
  dmPolicy: DmPolicy;
  showOnline: boolean;
  showBirthday: boolean;
  showCommunities: boolean;
  discoverable: boolean;
  notifications: NotificationSettings;
}
export interface SessionDevice {
  id: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
  current: boolean;
  device: string;
  browser: string;
}
