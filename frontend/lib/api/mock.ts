import type { ApiClient, ClusterAppealCase, ClusterEnforcementConfig, ClusterLadder, ClusterLadderStep, ClusterMemberAppeal, ClusterModerationOverview, Profile, UploadSignRequest, UploadSignResponse } from './types';
import { ClientApiError } from './errors';
import { withTimeout } from './timeout';
import {
  ADD_ASSET_ROLES,
  ASSET_CATALOG,
  ASSET_CATEGORY_ORDER,
  clientVersionSchema,
  DEFAULT_ASSETS,
  DM_FIRST_PAGE,
  DM_MAX_PAGE,
  DM_OLDER_PAGE,
  dmMessageQuerySchema,
  getAssetCatalogEntry,
  getRank,
  RANKS,
  AVATARS,
} from '@square/shared';

const MOCK_MIN_XP: Record<string, number> = {
  nobis: 0,
  node: 100,
  byte: 300,
  pixel: 650,
  pioneer: 1400,
  sentinel: 2200,
  validator: 3200,
  protocol: 4500,
  nexus: 6000,
  overclock: 8000,
  quantum: 11000,
  sovereign: 20000,
  infinity: 50000,
};
import {
  authRequestCodeRequestSchema,
  authRequestCodeResponseSchema,
  authSessionSchema,
  authSignupRequestSchema,
  authSignupResponseSchema,
  apiOkResponseSchema,
  authUserSchema,
  authVerifyCodeRequestSchema,
  authVerifyCodeResponseSchema,
  mentionRecordSchema,
  mentionSeenRequestSchema,
  mentionableMembersPageSchema,
  mentionableQuerySchema,
  reactionPathSchema,
  reactionSummaryResponseSchema,
  reactionUpdatedEventSchema,
  reactionUsersQuerySchema,
  reactionUsersPageSchema,
  schoolSchema,
  schoolSearchQuerySchema,
  userSchema,
  usernameAvailableQuerySchema,
  usernameAvailableResponseSchema,
  unreadCountsSchema,
  unreadSummarySchema,
  userSettingsSchema,
  setAvatarRequestSchema,
  setAvatarResponseSchema,
  getAvatar,
  isAvatarUnlocked,
} from '@square/shared';
import { clearSession } from '../session';
import {
  isAllowedReactionEmoji,
  normalizeReactionEmoji,
  setMyReactionSummary,
} from '@square/shared';
import {
  activities as seedActivities,
  assets as seedAssets,
  badges,
  blockedUsers as seedBlocked,
  campaigns as seedCampaigns,
  communities as seedCommunities,
  conversations as seedConversations,
  directMessages as seedDMs,
  items as seedItems,
  memberships as seedMemberships,
  posts as seedPosts,
  projects as seedProjects,
  reservedTaken,
  schoolAliases,
  schools,
  users,
} from './seed';
import type {
  Asset,
  AssetCatalogEntry,
  AssetCategoryGroup,
  AssetItem,
  AssetPermissions,
  AuthSession,
  BlockedUser,
  Campaign,
  Community,
  CommunityDetail,
  CommunityMember,
  CommunityMembers,
  Conversation,
  DirectMessage,
  DiscoverBirthday,
  DiscoverCommunity,
  DiscoverEvent,
  DiscoverPerson,
  DiscoverResponse,
  DiscoverStudent,
  ExploreCommunity,
  MentionRecord,
  MentionScope,
  MentionableMember,
  Post,
  PresenceStatus,
  Project,
  ReactionScope,
  ReactionSummary,
  ReactionUpdatedEvent,
  ReactionUser,
  Role,
  SearchResult,
  SearchPage,
  SearchSuggested,
  UpcomingEventsPage,
  NewSchoolPage,
  User,
  UserSettings,
  SessionDevice,
  CommunityNotification,
} from '@square/shared';

const delay = (ms = 200) => new Promise((r) => setTimeout(r, ms));
let posts: Post[] = [...seedPosts];
let assets: Asset[] = JSON.parse(JSON.stringify(seedAssets)) as Asset[];
let items: AssetItem[] = [...seedItems];
let projects = [...seedProjects];
let campaignState: Campaign[] = JSON.parse(JSON.stringify(seedCampaigns)) as Campaign[];
const communitiesState: Community[] = JSON.parse(JSON.stringify(seedCommunities)) as Community[];
const memberships: Record<string, { userId: string; role: Role }[]> = JSON.parse(
  JSON.stringify(seedMemberships)
) as typeof seedMemberships;
const mockCommunityInvites = new Map<string, {
  id: string;
  code: string;
  communityId: string;
  expiresAt: string;
  createdAt: string;
  maxUses: number | null;
  uses: number;
  revoked: boolean;
}>();
type MockRule = {
  id: string;
  communityId: string;
  title: string;
  description: string;
  category: "conduct" | "content" | "promotion" | "safety" | "other";
  position: number;
  status: "active" | "archived";
  version: number;
  severity: "low" | "medium" | "high";
  enforcementType: "manual" | "rate" | "repeat" | "links" | "mentions";
  enforcementConfig: ClusterEnforcementConfig;
  actionMode: "block" | "flag" | "auto";
  ladderSteps: ClusterLadderStep[] | null;
  ladderWindowDays: number | null;
  severityJumpStep: number | null;
  createdAt: string;
  updatedAt: string;
};
type MockAppeal = {
  id: string;
  communityId: string;
  actionId: string;
  userId: string;
  reason: string;
  supportingText: string;
  status: "submitted" | "under_review" | "accepted" | "rejected" | "withdrawn";
  reviewerId: string | null;
  decisionExplanation: string;
  decidedAt: string | null;
  createdAt: string;
};
type MockReport = {
  id: string;
  communityId: string;
  reporterId: string;
  targetKind: "message" | "user";
  targetId: string;
  reportedUserId: string | null;
  reason: string;
  note: string;
  ruleId: string | null;
  ruleVersion: number | null;
  status: "open" | "resolved" | "dismissed";
  createdAt: string;
};
type MockAction = {
  id: string;
  action: string;
  reason: string;
  communityId: string;
  targetUserId: string | null;
  createdAt: string;
  expiresAt: string | null;
};
type MockRestriction = {
  userIdKey: string;
  userId: string;
  username: string;
  restriction: "timeout" | "banned";
  expiresAt: string | null;
  reason: string;
  actionId: string;
  createdAt: string;
  createdByUsername: string | null;
};
const mockRules: Record<string, MockRule[]> = {};
const mockRulesRequired: Record<string, boolean> = {};
const mockRulesVersion: Record<string, number> = {};
const mockRuleAgreements = new Map<string, number>();
const mockReports: MockReport[] = [];
const mockActions: MockAction[] = [];
const mockAppeals: MockAppeal[] = [];
const mockLadders: Record<string, ClusterLadder> = {};
let mockRestrictions: MockRestriction[] = [];
const mockNotices: Array<{
  id: string;
  communityId: string | null;
  kind: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}> = [];
function requireMockAdmin(slug: string): Community {
  const community = communityById(slug);
  const role = community ? roleIn(community.id) : null;
  if (!community) throw new ClientApiError({ code: 'NOT_FOUND', message: 'Cluster not found' });
  if (role !== 'owner' && role !== 'admin') {
    throw new ClientApiError({ code: 'community_forbidden', message: 'Admin access is required' });
  }
  return community;
}
function roleInFor(communityId: string, userId: string): Role | null {
  return memberships[communityId]?.find(member => member.userId === userId)?.role ?? null;
}
let currentUser: User = { ...users[0] };
let conversationsState: Conversation[] = JSON.parse(
  JSON.stringify(seedConversations)
) as Conversation[];
const hiddenConversations = new Set<string>();
let dms: DirectMessage[] = JSON.parse(JSON.stringify(seedDMs)) as DirectMessage[];
let blocked: BlockedUser[] = [...seedBlocked];
const mockSettings = new Map<string, UserSettings>();
function defaultMockSettings(): UserSettings {
  return userSettingsSchema.parse({
    dmPolicy: 'communities',
    showOnline: true,
    showBirthday: false,
    showCommunities: true,
    notifications: {
      directMessages: true,
      mentions: true,
      replies: true,
      eventReminders: true,
      communityAnnouncements: true,
      birthdays: false,
      reactions: false,
      inApp: true,
      email: true,
    },
  });
}
function effectiveMockPresence(userId: string): PresenceStatus | undefined {
  const user = users.find((entry) => entry.id === userId);
  if (!user) return undefined;
  if (userId === currentUser.id) return currentUser.presence === 'online' ? 'online' : 'offline';
  if (blocked.some((entry) => entry.id === userId || entry.username.toLowerCase() === user.username.toLowerCase())) {
    return undefined;
  }
  const settings = mockSettings.get(userId) ?? defaultMockSettings();
  return settings.showOnline && user.presence === 'online' ? 'online' : 'offline';
}
const mockCommunityNotifications = new Map<string, CommunityNotification>();
const mockCommunityAllNotifications = new Map<string, boolean>();
const mockStagedAttachments = new Map<string, { id: string; kind: 'image' | 'file'; name: string; sizeBytes: number; mime: string; url: string; thumbUrl?: string; displayUrl?: string }>();
const mockPendingEmail = new Map<string, string>();
const authAttempts = new Map<string, number>();
const initialMockSessions = authSessionSchema.array().parse([
  {
    id: 'mock-session-current',
    createdAt: new Date().toISOString(),
    lastUsedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    current: true,
  },
]);
const mockSessionsByUser = new Map<string, AuthSession[]>([[users[0].id, initialMockSessions]]);
let mockAuthenticatedUserId: string | null = users[0].id;
const reactionListeners = new Map<
  string,
  {
    listeners: Set<(event: ReactionUpdatedEvent) => void>;
    timer?: ReturnType<typeof setInterval>;
    tick: number;
  }
>();
type MockMention = MentionRecord & { scope: MentionScope; roomId: string; userId: string };
let mentionSequence = 0;
const mockMentions: MockMention[] = [
  ...posts.flatMap((message) =>
    (message.mentionedUserIds || []).map((userId) => ({
      scope: 'asset' as const,
      roomId: message.assetId,
      userId,
      messageId: message.id,
      seq: ++mentionSequence,
      createdAt: message.createdAt,
    }))
  ),
  ...dms.flatMap((message) =>
    (message.mentionedUserIds || []).map((userId) => ({
      scope: 'dm' as const,
      roomId: message.conversationId,
      userId,
      messageId: message.id,
      seq: ++mentionSequence,
      createdAt: message.createdAt,
    }))
  ),
];
const seenMockMentions = new Set<string>();

function requireMockSession(): string {
  if (!mockAuthenticatedUserId) {
    throw new ClientApiError({ code: 'unauthenticated', message: 'Sign in to continue' });
  }
  return mockAuthenticatedUserId;
}

function startMockSession(userId: string): void {
  const sessions = mockSessionsByUser.get(userId) ?? [];
  if (sessions.length === 0) {
    const now = new Date();
    mockSessionsByUser.set(
      userId,
      authSessionSchema.array().parse([
        {
          id: `mock-session-${crypto.randomUUID()}`,
          createdAt: now.toISOString(),
          lastUsedAt: now.toISOString(),
          expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          current: true,
        },
      ])
    );
  }
  mockAuthenticatedUserId = userId;
}

const MOCK_USERS_KEY = 'square.mock-users.v1';
const MOCK_LAST_USER_KEY = 'square.mock-session-user.v1';
const initialAccounts = [
  { email: 'amaka@example.com', user: users[0], profileComplete: true },
  { email: 'tunde@example.com', user: users[1], profileComplete: true },
  { email: 'kemi@example.com', user: users[2], profileComplete: true },
];
type MockAccount = { email: string; user: User; profileComplete: boolean };
type SignupTicket = { email: string; expiresAt: number };

function sanitizedUserData(user: User): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(user).filter(([key]) => key !== 'dob' && key !== 'email')
  );
}

function toPublicUser(user: User): User {
  return userSchema.parse(sanitizedUserData(user));
}

function toAuthUser(user: User) {
  const account = mockAccounts.find((entry) => entry.user.id === user.id);
  return authUserSchema.parse({
    ...sanitizedUserData(user),
    profileComplete: account?.profileComplete ?? false,
  });
}

function readAccounts(): MockAccount[] {
  if (typeof window === 'undefined') return initialAccounts;
  try {
    const stored = window.localStorage.getItem(MOCK_USERS_KEY);
    if (!stored) {
      window.localStorage.setItem(MOCK_USERS_KEY, JSON.stringify(initialAccounts));
      return initialAccounts;
    }
    const parsed: unknown = JSON.parse(stored);
    if (
      Array.isArray(parsed) &&
      parsed.every((entry) => entry && typeof entry.email === 'string' && entry.user?.id)
    ) {
      const byEmail = new Map(initialAccounts.map((account) => [account.email, account]));
      for (const stored of parsed as Array<Partial<MockAccount>>) {
        const email = stored.email!.toLowerCase();
        const seeded = initialAccounts.find(
          (account) => account.email === email && account.user.id === stored.user!.id
        );
        byEmail.set(email, {
          email,
          user: stored.user!,
          profileComplete:
            typeof stored.profileComplete === 'boolean'
              ? stored.profileComplete
              : (seeded?.profileComplete ?? false),
        });
      }
      const merged = [...byEmail.values()];
      window.localStorage.setItem(MOCK_USERS_KEY, JSON.stringify(merged));
      return merged;
    }
  } catch {
    // Storage may be disabled; seeded in-memory accounts remain available.
  }
  return initialAccounts;
}

function saveAccounts(accounts: MockAccount[]) {
  try {
    window.localStorage.setItem(MOCK_USERS_KEY, JSON.stringify(accounts));
  } catch {
    /* Memory-only fallback. */
  }
}

let mockAccounts = readAccounts();
const mockRuntime = globalThis as typeof globalThis & {
  __squareMockSignupTickets?: Map<string, SignupTicket>;
};
const mockTickets = (mockRuntime.__squareMockSignupTickets ??= new Map());
for (const account of mockAccounts) {
  if (!users.some((user) => user.id === account.user.id)) users.push(toPublicUser(account.user));
}
if (typeof window !== 'undefined') {
  try {
    const activeId = window.localStorage.getItem(MOCK_LAST_USER_KEY);
    const active = mockAccounts.find((account) => account.user.id === activeId);
    if (active) currentUser = toPublicUser(active.user);
  } catch {
    /* Keep the seeded user when storage is unavailable. */
  }
}

function reactionRoomKey(scope: ReactionScope, roomId: string) {
  return `${scope}:${roomId}`;
}
function mentionKey(scope: MentionScope, roomId: string, messageId: string, userId: string) {
  return `${scope}:${roomId}:${messageId}:${userId}`;
}
function unseenMentions(scope: MentionScope, roomId: string) {
  return mockMentions
    .filter(
      (mention) =>
        mention.scope === scope &&
        mention.roomId === roomId &&
        mention.userId === currentUser.id &&
        !seenMockMentions.has(mentionKey(scope, roomId, mention.messageId, mention.userId))
    )
    .sort((a, b) => a.seq - b.seq);
}
function unreadMentionCount(scope: MentionScope, roomId: string, unread: number) {
  return Math.min(Math.max(0, unread), unseenMentions(scope, roomId).length);
}
function recordMentions(
  scope: MentionScope,
  roomId: string,
  messageId: string,
  createdAt: string,
  ids: string[]
) {
  for (const userId of new Set(ids)) {
    if (
      userId === currentUser.id ||
      mockMentions.some(
        (mention) =>
          mention.scope === scope &&
          mention.roomId === roomId &&
          mention.messageId === messageId &&
          mention.userId === userId
      )
    )
      continue;
    mockMentions.push({ scope, roomId, messageId, userId, seq: ++mentionSequence, createdAt });
  }
}
function getReactionMessage(
  scope: ReactionScope,
  roomId: string,
  messageId: string
): Post | DirectMessage | undefined {
  return scope === 'asset'
    ? posts.find((message) => message.id === messageId && message.assetId === roomId)
    : dms.find((message) => message.id === messageId && message.conversationId === roomId);
}
function emitReactionEvent(event: ReactionUpdatedEvent) {
  const validatedEvent = reactionUpdatedEventSchema.parse(event);
  reactionListeners
    .get(reactionRoomKey(event.scope, event.roomId))
    ?.listeners.forEach((listener) => listener(validatedEvent));
}
async function applyMyReaction(
  scope: ReactionScope,
  roomId: string,
  messageId: string,
  emoji: string | null,
  clientId: string
) {
  await delay(70);
  if (emoji !== null && !emoji.trim()) throw new Error('setMyReaction requires a non-empty emoji');
  const normalized = emoji === null ? null : normalizeReactionEmoji(emoji);
  if (normalized !== null && !normalized.trim())
    throw new Error('setMyReaction requires a non-empty emoji');
  if (normalized !== null && !isAllowedReactionEmoji(normalized))
    throw new ClientApiError({ code: 'EMOJI_NOT_ALLOWED', message: 'This emoji is not allowed' });
  const message = getReactionMessage(scope, roomId, messageId);
  if (!message || message.deleted)
    throw new ClientApiError({ code: 'NOT_FOUND', message: 'Message not found' });
  if (scope === 'asset') {
    const asset = assetById(roomId);
    const role = asset ? roleIn(asset.communityId) : null;
    if (!asset || !canRead(asset, role) || !canPost(asset, role)) {
      throw new ClientApiError({
        code: 'ASSET_FORBIDDEN',
        message: 'You cannot react in this asset',
      });
    }
  } else {
    const conversation = conversationsState.find((item) => item.id === roomId);
    const blockedPeer =
      conversation && blocked.some((user) => user.username === conversation.participant.username);
    if (!conversation || conversation.blocked || blockedPeer) {
      throw new ClientApiError({ code: 'DM_BLOCKED', message: "You can't message this user" });
    }
  }

  const currentReactions = message.reactions || [];
  const mineBefore = currentReactions.find((reaction) => reaction.me)?.emoji;
  try {
    message.reactions = setMyReactionSummary(currentReactions, normalized, currentUser.id);
  } catch {
    throw new ClientApiError({ code: 'REACTION_LIMIT_REACHED', message: 'Reaction limit reached' });
  }
  const reactions = message.reactions.map((reaction) => ({ ...reaction }));
  const eventEmoji = normalized ?? mineBefore;
  if (eventEmoji) {
    emitReactionEvent({
      type: 'reaction.updated',
      scope,
      roomId,
      messageId,
      emoji: eventEmoji,
      count: reactions.find((r) => r.emoji === eventEmoji)?.count ?? 0,
      op: normalized === null ? 'remove' : 'add',
      userId: currentUser.id,
      clientId,
    });
  }
  return reactionSummaryResponseSchema.parse({ reactions });
}
function updateReactionCount(message: Post | DirectMessage, emoji: string, count: number) {
  const reactions = message.reactions || [];
  const exists = reactions.some((reaction) => reaction.emoji === emoji);
  message.reactions =
    count > 0
      ? exists
        ? reactions.map((reaction) =>
            reaction.emoji === emoji ? { ...reaction, count } : reaction
          )
        : [...reactions, { emoji, count, me: false }]
      : reactions.filter((reaction) => reaction.emoji !== emoji);
}
function paginate<T>(itemsIn: T[], nextCursor: string | null = null) {
  return { items: itemsIn, nextCursor };
}
function afterFilter<T extends { createdAt?: string; id: string }>(
  itemsIn: T[],
  after?: string
): T[] {
  if (!after) return itemsIn;
  const [afterTime, afterId] = after.includes('|') ? after.split('|') : [after, ''];
  return itemsIn.filter(
    (p) => (p.createdAt || '') > afterTime || ((p.createdAt || '') === afterTime && p.id > afterId)
  );
}
function communityById(idOrSlug: string) {
  return communitiesState.find((c) => c.id === idOrSlug || c.slug === idOrSlug);
}
function assetById(idOrSlug: string) {
  return assets.find((a) => a.id === idOrSlug || a.slug === idOrSlug);
}
function roleIn(communityId: string): Role | null {
  return memberships[communityId]?.find((m) => m.userId === currentUser.id)?.role ?? null;
}
function canManageAssets(communityId: string): boolean {
  const role = roleIn(communityId);
  return role !== null && (ADD_ASSET_ROLES as readonly Role[]).includes(role);
}
function roleFor(communityId: string, username: string): Role | null {
  const u = users.find((x) => x.username === username);
  return u ? (memberships[communityId]?.find((m) => m.userId === u.id)?.role ?? null) : null;
}
function canRead(asset: Asset, role: Role | null): boolean {
  if (asset.hiddenFromMembers && (!role || role === 'member')) return false;
  return role
    ? asset.permissions.canRead.includes(role)
    : asset.permissions.canRead.includes('member');
}
function canPost(asset: Asset, role: Role | null): boolean {
  return !!role && asset.permissions.canPost.includes(role);
}
function assetFromCatalog(communityId: string, entry: AssetCatalogEntry, order: number): Asset {
  return {
    id: `${communityId}-${entry.key}`,
    communityId,
    name: entry.name,
    slug: entry.key,
    description: entry.description,
    kind: entry.kind,
    category: entry.category,
    permissions: JSON.parse(JSON.stringify(entry.permissions)) as AssetPermissions,
    isDefault: !!entry.isDefault,
    catalogKey: entry.key,
    order,
    hiddenFromMembers: entry.hiddenFromMembers ?? false,
    locked: false,
    unreadCount: 0,
    mentions: 0,
    lastReadPostId: null,
  };
}
function allCommunityAssets(communityId: string): Asset[] {
  const communityAssets = assets.filter((asset) => asset.communityId === communityId);
  const byKey = new Map(communityAssets.map((asset) => [asset.catalogKey, asset]));
  const defaults = DEFAULT_ASSETS.map((entry, order) => {
    const stored = byKey.get(entry.key);
    const asset = stored || assetFromCatalog(communityId, entry, order);
    return {
      ...asset,
      name: entry.name,
      slug: entry.key,
      description: entry.description,
      kind: entry.kind,
      category: entry.category,
      permissions: JSON.parse(JSON.stringify(entry.permissions)) as AssetPermissions,
      isDefault: true,
      catalogKey: entry.key,
      order,
      hiddenFromMembers: entry.hiddenFromMembers ?? false,
    };
  });
  const optional = communityAssets
    .filter((asset) => !DEFAULT_ASSETS.some((entry) => entry.key === asset.catalogKey))
    .map((asset) => {
      const entry = getAssetCatalogEntry(asset.catalogKey);
      if (!entry || entry.isDefault)
        throw new Error(`Unknown asset catalog key: ${asset.catalogKey || asset.id}`);
      return {
        ...asset,
        name: entry.name,
        slug: entry.key,
        kind: entry.kind,
        category: entry.category,
        catalogKey: entry.key,
        isDefault: false,
      };
    });
  return [...defaults, ...optional];
}
function groupedAssets(communityId: string): AssetCategoryGroup[] {
  const visible = visibleAssets(communityId);
  return ASSET_CATEGORY_ORDER.map((category) => ({
    category,
    assets: visible.filter(
      (asset) => getAssetCatalogEntry(asset.catalogKey)?.category === category
    ),
  })).filter((group) => group.assets.length > 0);
}
function visibleAssets(communityId: string): Asset[] {
  const role = roleIn(communityId);
  const categoryOrder = new Map(ASSET_CATEGORY_ORDER.map((category, index) => [category, index]));
  return allCommunityAssets(communityId)
    .filter((asset) => canRead(asset, role))
    .map((asset) => summarizeAsset({ ...asset, locked: !canPost(asset, role) }))
    .sort(
      (a, b) =>
        (categoryOrder.get(getAssetCatalogEntry(a.catalogKey)?.category || 'Information') ?? 0) -
          (categoryOrder.get(getAssetCatalogEntry(b.catalogKey)?.category || 'Information') ?? 0) ||
        a.order - b.order
    );
}
function withCommunityState(c: Community): Community {
  const role = roleIn(c.id);
  return { ...c, joined: !!role, role, notifyAll: mockCommunityAllNotifications.get(c.id) ?? c.notifyAll ?? true };
}
function summarizeAsset(asset: Asset): Asset {
  const unread = asset.unreadCount || 0;
  return { ...asset, mentions: unreadMentionCount('asset', asset.id, unread) };
}
function summarizeConversation(conversation: Conversation): Conversation {
  const participant = users.find((user) => user.id === conversation.participant.id);
  const presence = conversation.blocked ? undefined : effectiveMockPresence(conversation.participant.id);
  return {
    ...conversation,
    participant: {
      ...conversation.participant,
      rank: participant?.rank ?? conversation.participant.rank ?? 'nobis',
    },
    presence,
    mentions: unreadMentionCount('dm', conversation.id, conversation.unreadCount),
  };
}
const largePickerMembers: MentionableMember[] = Array.from({ length: 500 }, (_, index) => {
  const suffix = String(index + 1).padStart(3, '0');
  return {
    id: `wc-picker-${suffix}`,
    username: `campus-member-${suffix}`,
    rank: RANKS[index % RANKS.length].key,
    schoolName: 'Western College',
    role: 'member',
    presence: index % 4 === 0 ? 'online' : 'offline',
  };
});
function mentionableCandidates(scope: MentionScope, roomId: string): MentionableMember[] {
  if (scope === 'dm') {
    const conversation = conversationsState.find((item) => item.id === roomId);
    if (!conversation)
      throw new ClientApiError({ code: 'NOT_FOUND', message: 'Conversation not found' });
    const person = users.find((user) => user.id === conversation.participant.id);
    return [
      {
        id: conversation.participant.id,
        username: conversation.participant.username,
        rank: person?.rank ?? 'nobis',
        avatar: person?.avatar,
        schoolName: person?.schoolName,
        presence: person ? effectiveMockPresence(person.id) : undefined,
      },
    ];
  }
  const asset = assetById(roomId);
  if (!asset) throw new ClientApiError({ code: 'NOT_FOUND', message: 'Asset not found' });
  const memberRows = memberships[asset.communityId] || [];
  const candidates = memberRows
    .filter((row) => asset.permissions.canRead.includes(row.role))
    .map((row): MentionableMember | null => {
      const person = users.find((user) => user.id === row.userId);
      return person
        ? {
            id: person.id,
            username: person.username,
            rank: person.rank ?? 'nobis',
            avatar: person.avatar,
            schoolName: person.schoolName,
            role: row.role,
            presence: effectiveMockPresence(person.id),
          }
        : null;
    })
    .filter((member): member is MentionableMember => member !== null);
  if (asset.communityId === 'wc' && asset.permissions.canRead.includes('member'))
    candidates.push(...largePickerMembers);
  const recentSpeakerIds = (
    scope === 'asset' ? posts.filter((post) => post.assetId === roomId) : []
  )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 200)
    .map((post) => post.authorId);
  const recentRank = new Map(recentSpeakerIds.map((id, index) => [id, index]));
  return candidates.sort(
    (a, b) =>
      (recentRank.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
        (recentRank.get(b.id) ?? Number.MAX_SAFE_INTEGER) || a.username.localeCompare(b.username)
  );
}
function resolveMentionIds(scope: MentionScope, roomId: string, text: string): string[] {
  const safeText = text.replace(/`+[^`]*`+/g, ' ');
  const candidates = mentionableCandidates(scope, roomId);
  const byUsername = new Map(
    candidates.map((member) => [member.username.replace(/^#/, '').toLowerCase(), member])
  );
  const ids: string[] = [];
  const token =
    /(^|[^\p{L}\p{N}._%+-])@([\p{L}\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}\u200D\uFE0F]+(?:-[\p{L}\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}\u200D\uFE0F]+)*)/gu;
  for (const match of safeText.matchAll(token)) {
    const member = byUsername.get(match[2].toLowerCase());
    if (
      !member ||
      member.id === currentUser.id ||
      blocked.some((entry) => entry.id === member.id || entry.username === member.username)
    )
      continue;
    if (!ids.includes(member.id)) ids.push(member.id);
    if (ids.length === 5) break;
  }
  return ids;
}

function todayBirthdays(): DiscoverBirthday[] {
  const today = new Date();
  const todayStr = `${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const bdayUsers = users.filter((u) => u.birthdayToday && u.showBirthday);
  return bdayUsers.map((u) => ({
    id: u.id,
    username: u.username,
    rank: u.rank ?? 'nobis',
    displayName: u.displayName,
    avatar: u.avatar,
    verifiedStudent: u.verifiedStudent,
    isCurrentUser: u.id === currentUser.id,
  }));
}

function upcomingEvents(): DiscoverEvent[] {
  const now = new Date();
  const eventItems = items
    .filter((i) => i.assetId.endsWith('-events') && i.date && new Date(i.date) >= now)
    .slice(0, 5);
  return eventItems.map((item) => {
    const asset = assets.find((a) => a.id === item.assetId);
    const community = communitiesState.find((c) => c.id === asset?.communityId);
    return {
      id: item.id,
      title: item.title,
      communityName: community?.name || '',
      communitySlug: community?.slug || '',
      date: item.date!,
      time: item.place,
      place: item.place,
    };
  });
}

function newStudents(): DiscoverStudent[] {
  const currentSchool = currentUser.schoolId;
  if (!currentSchool) return [];
  const recentUsers = users
    .filter((u) => u.schoolId === currentSchool && u.id !== currentUser.id)
    .slice(0, 4);
  return recentUsers.map((u) => ({
    id: u.id,
    username: u.username,
    rank: u.rank ?? 'nobis',
    displayName: u.displayName,
    avatar: u.avatar,
    verifiedStudent: u.verifiedStudent,
  }));
}

function suggestedPeople(): DiscoverPerson[] {
  const myCommunities = communitiesState.filter((c) => roleIn(c.id));
  const myCommunityIds = new Set(myCommunities.map((c) => c.id));
  const mySkills = new Set(currentUser.skills || []);

  return users
    .filter((u) => u.id !== currentUser.id)
    .map((u) => {
      const sharedCommunities =
        myCommunityIds.size > 0
          ? [...myCommunityIds].filter((id) => memberships[id]?.some((m) => m.userId === u.id))
              .length
          : 0;
      const sharedInterests = (u.skills || []).filter((s) => mySkills.has(s));
      const canMessage = !blocked.some((b) => b.username === u.username);
      return {
        id: u.id,
        username: u.username,
        rank: u.rank ?? 'nobis',
        displayName: u.displayName,
        avatar: u.avatar,
        schoolName: u.schoolName,
        verifiedStudent: u.verifiedStudent,
        sharedCommunities,
        sharedInterests,
        interests: u.skills || [],
        canMessage,
      };
    })
    .filter((p) => p.sharedCommunities > 0 || p.sharedInterests.length > 0)
    .sort(
      (a, b) =>
        b.sharedCommunities - a.sharedCommunities ||
        b.sharedInterests.length - a.sharedInterests.length
    )
    .slice(0, 8);
}

function topCommunities(): DiscoverCommunity[] {
  const joinedSlugs = new Set(currentUser.joinedCommunitySlugs || []);
  return communitiesState
    .filter((c) => c.isPublic !== false && !joinedSlugs.has(c.slug))
    .sort((a, b) => b.memberCount - a.memberCount)
    .slice(0, 10)
    .map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      blurb: c.blurb,
      memberCount: c.memberCount,
      onlineCount: c.onlineCount,
      category: c.category,
      bannerUrl: c.bannerUrl,
      avatar: c.avatar,
      isPublic: c.isPublic !== false,
    }));
}

function interestCommunities(): DiscoverCommunity[] {
  const mySkills = new Set(currentUser.skills || []);
  const joinedSlugs = new Set(currentUser.joinedCommunitySlugs || []);
  return communitiesState
    .filter(
      (c) =>
        c.isPublic !== false &&
        !joinedSlugs.has(c.slug) &&
        (c.categories || [c.category]).some((cat) => mySkills.has(cat))
    )
    .sort((a, b) => b.memberCount - a.memberCount)
    .slice(0, 6)
    .map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      blurb: c.blurb,
      memberCount: c.memberCount,
      onlineCount: c.onlineCount,
      category: c.category,
      bannerUrl: c.bannerUrl,
      avatar: c.avatar,
      isPublic: c.isPublic !== false,
    }));
}

export async function mockGoogleSignIn(mode: 'login' | 'signup') {
  await delay();
  let forceUnknown = false;
  let forceExisting = false;
  try {
    forceUnknown = window.localStorage.getItem('square.mock-google-unknown') === '1';
    forceExisting = window.localStorage.getItem('square.mock-google-existing') === '1';
    window.localStorage.removeItem('square.mock-google-unknown');
    window.localStorage.removeItem('square.mock-google-existing');
  } catch {
    /* Local mock sign-in still works without storage. */
  }
  if (forceUnknown) {
    const signupTicket = `mock_${crypto.randomUUID()}`;
    mockTickets.set(signupTicket, {
      email: `google-${crypto.randomUUID()}@example.test`,
      expiresAt: Date.now() + 15 * 60 * 1000,
    });
    return { kind: 'new' as const, signupTicket };
  }
  if (forceExisting || mode === 'login') {
    const account = mockAccounts[0];
    if (!account)
      throw new ClientApiError({
        code: 'unauthenticated',
        message: 'No mock account is available',
      });
    currentUser = toPublicUser(account.user);
    startMockSession(account.user.id);
    return {
      kind: 'existing' as const,
      user: authUserSchema.parse({
        ...sanitizedUserData(account.user),
        profileComplete: account.profileComplete,
      }),
    };
  }
  const signupTicket = `mock_${crypto.randomUUID()}`;
  mockTickets.set(signupTicket, {
    email: `google-${crypto.randomUUID()}@example.test`,
    expiresAt: Date.now() + 15 * 60 * 1000,
  });
  return { kind: 'new' as const, signupTicket };
}

export const mockApi: ApiClient = withTimeout({
  async googleStart() {
    throw new Error('Google start is handled by navigation in the mock auth flow');
  },
  async googleCallback() {
    throw new Error('Google callback is handled by navigation in the mock auth flow');
  },
  async getClientVersion() {
    return clientVersionSchema.parse({ minClientVersion: '1.0.0', latestVersion: '1.0.0' });
  },
  async requestCode(email) {
    const request = authRequestCodeRequestSchema.parse({ email });
    await delay();
    authAttempts.set(request.email.trim().toLowerCase(), 0);
    return authRequestCodeResponseSchema.parse({ ok: true });
  },
  async verifyCode(email, code) {
    await delay();
    const request = authVerifyCodeRequestSchema.parse({ email, code });
    const normalizedEmail = request.email.trim().toLowerCase();
    if (code === '000000') {
      const attempts = (authAttempts.get(normalizedEmail) || 0) + 1;
      authAttempts.set(normalizedEmail, attempts);
      if (attempts >= 5) {
        throw new ClientApiError({
          code: 'too_many_attempts',
          message: 'Too many attempts. Request a new code.',
          field: 'code',
        });
      }
      throw new ClientApiError({
        code: 'code_invalid',
        message: 'That code is invalid',
        field: 'code',
      });
    }
    const account = mockAccounts.find(
      (entry) => entry.email.toLowerCase() === request.email.trim().toLowerCase()
    );
    if (account) {
      currentUser = toPublicUser(account.user);
      startMockSession(account.user.id);
      try {
        window.localStorage.setItem(MOCK_LAST_USER_KEY, currentUser.id);
      } catch {
        /* Session cookie remains authoritative. */
      }
      return authVerifyCodeResponseSchema.parse({
        isNewUser: false,
        user: authUserSchema.parse({
          ...sanitizedUserData(account.user),
          profileComplete: account.profileComplete,
        }),
      });
    }
    const signupTicket = `mock_${crypto.randomUUID()}`;
    mockTickets.set(signupTicket, {
      email: request.email.trim().toLowerCase(),
      expiresAt: Date.now() + 15 * 60 * 1000,
    });
    return authVerifyCodeResponseSchema.parse({ isNewUser: true, signupTicket });
  },
  async signup(data) {
    const request = authSignupRequestSchema.parse(data);
    await delay();
    const ticket = mockTickets.get(request.signupTicket);
    if (!ticket || ticket.expiresAt <= Date.now()) {
      mockTickets.delete(request.signupTicket);
      throw new ClientApiError({
        code: 'signup_ticket_invalid',
        message: 'Signup ticket is invalid',
      });
    }
    if (mockAccounts.some((account) => account.email === ticket.email)) {
      throw new ClientApiError({ code: 'ACCOUNT_EXISTS', message: 'Account already exists' });
    }
    const normalized = request.username.replace(/^#/, '').toLowerCase();
    if (
      !normalized ||
      mockAccounts.some((account) => account.user.username.toLowerCase() === normalized) ||
      reservedTaken.has(`#${normalized}`)
    ) {
      throw new ClientApiError({
        code: 'USERNAME_TAKEN',
        message: 'Username is unavailable',
        field: 'username',
      });
    }
    const school = schools.find((entry) => entry.id === request.schoolId);
    if (
      !school ||
      !request.dateOfBirth ||
      new Date(request.dateOfBirth).toString() === 'Invalid Date'
    ) {
      throw new ClientApiError({ code: 'INVALID_SIGNUP', message: 'Signup details are invalid' });
    }
    const birthDate = new Date(`${request.dateOfBirth}T00:00:00`);
    const ageLimit = new Date();
    ageLimit.setFullYear(ageLimit.getFullYear() - 16);
    if (birthDate > ageLimit || birthDate > new Date()) {
      throw new ClientApiError({ code: 'age_not_allowed', message: 'Age requirement not met' });
    }
    const created: User = {
      id: `u_${crypto.randomUUID()}`,
      username: normalized,
      rank: 'nobis',
      schoolId: school.id,
      schoolName: school.name,
      educationStatus: request.educationStatus,
      verifiedStudent: false,
      joinedAt: new Date().toISOString(),
      badgeIds: [],
      skills: [],
      presence: 'online',
    };
    const account: MockAccount = { email: ticket.email, user: created, profileComplete: true };
    mockAccounts = [...mockAccounts, account];
    saveAccounts(mockAccounts);
    users.push(created);
    currentUser = created;
    startMockSession(created.id);
    try {
      window.localStorage.setItem(MOCK_LAST_USER_KEY, created.id);
    } catch {
      /* Session cookie remains authoritative. */
    }
    mockTickets.delete(request.signupTicket);
    return authSignupResponseSchema.parse({ user: toAuthUser(created) });
  },
  async listSessions() {
    await delay();
    const userId = requireMockSession();
    return authSessionSchema.array().parse(mockSessionsByUser.get(userId) ?? []);
  },
  async revokeSession(id) {
    await delay();
    const userId = requireMockSession();
    const sessions = mockSessionsByUser.get(userId) ?? [];
    const session = sessions.find((entry) => entry.id === id);
    if (!session) {
      throw new ClientApiError({ code: 'not_found', message: 'Session not found' });
    }
    mockSessionsByUser.set(
      userId,
      sessions.filter((entry) => entry.id !== id)
    );
    if (session.current) {
      mockAuthenticatedUserId = null;
      if (typeof window !== 'undefined') await clearSession();
    }
  },
  async logout() {
    await delay();
    const userId = requireMockSession();
    mockSessionsByUser.set(
      userId,
      (mockSessionsByUser.get(userId) ?? []).filter((session) => !session.current)
    );
    mockAuthenticatedUserId = null;
    if (typeof window !== 'undefined') await clearSession();
  },
  async logoutAll() {
    await delay();
    const userId = requireMockSession();
    mockSessionsByUser.set(userId, []);
    mockAuthenticatedUserId = null;
    if (typeof window !== 'undefined') await clearSession();
  },
  async logoutOtherSessions() {
    await delay();
    const userId = requireMockSession();
    mockSessionsByUser.set(
      userId,
      (mockSessionsByUser.get(userId) ?? []).filter((session) => session.current)
    );
  },
  async usernameAvailable(username) {
    await delay(180);
    const normalized = username.replace(/^#/, '').toLowerCase();
    usernameAvailableQuerySchema.parse({ u: normalized });
    return usernameAvailableResponseSchema.parse({
      available:
        !reservedTaken.has(normalized) &&
        !reservedTaken.has(`#${normalized}`) &&
        !mockAccounts.some((account) => account.user.username.toLowerCase() === normalized),
    });
  },
  async listSchools(query) {
    await delay(100);
    const search = query?.trim();
    if (!search || search.length < 2) return [];
    const { q } = schoolSearchQuerySchema.parse({ q: search });
    const normalized = q.toLowerCase();
    return schools
      .filter(
        (school) =>
          school.name.toLowerCase().includes(normalized) ||
          school.id.toLowerCase().includes(normalized) ||
          (schoolAliases[school.id] ?? []).some((alias) => alias.toLowerCase().includes(normalized))
      )
      .map((school) => schoolSchema.parse(school));
  },
  async me() {
    await delay(100);
    const userId = requireMockSession();
    const authenticatedUser = mockAccounts.find((account) => account.user.id === userId);
    if (!authenticatedUser)
      throw new ClientApiError({ code: 'unauthenticated', message: 'Sign in to continue' });
    currentUser = toPublicUser(authenticatedUser.user);
    if (typeof window !== 'undefined') {
      try {
        const activeId = window.localStorage.getItem(MOCK_LAST_USER_KEY);
        const active = mockAccounts.find((account) => account.user.id === activeId);
        if (active) currentUser = toPublicUser(active.user);
      } catch {
        /* Keep the current in-memory user. */
      }
    }
    return toPublicUser(currentUser);
  },
  async updateMe(data) {
    await delay(120);
    const userId = requireMockSession();
    if (userId !== currentUser.id)
      throw new ClientApiError({ code: 'unauthenticated', message: 'Sign in to continue' });
    currentUser = userSchema.parse({ ...toPublicUser(currentUser), ...data });
    return currentUser;
  },
  async setAvatar(data) {
    await delay(180);
    const input = setAvatarRequestSchema.parse(data);
    const avatar = getAvatar(input.avatarId);
    if (!avatar)
      throw new ClientApiError(
        { code: 'avatar_unknown', message: 'Choose a valid Square avatar', field: 'avatarId' },
        400
      );
    if (avatar.tier === 'exclusive' && !isAvatarUnlocked(input.avatarId, currentUser.rank)) {
      throw new ClientApiError(
        {
          code: 'AVATAR_LOCKED',
          message: `Reach ${avatar.rankRequired ?? 'a higher rank'} to unlock this avatar`,
          field: 'avatarId',
          details: { rankRequired: avatar.rankRequired },
        },
        403
      );
    }
    currentUser = userSchema.parse({
      ...toPublicUser(currentUser),
      avatar: { id: avatar.id },
    });
    return setAvatarResponseSchema.parse({ avatar: { id: avatar.id } });
  },
  async getAvatarCatalog() {
    await delay(40);
    const userId = requireMockSession();
    const user = users.find((item) => item.id === userId);
    const rank = user?.rank ?? 'nobis';
    return AVATARS.map((avatar) => ({
      id: avatar.id,
      key: avatar.id,
      name: avatar.name,
      category: avatar.category,
      tier: avatar.tier,
      unlockRank: avatar.rankRequired ?? null,
      requiredRank: avatar.rankRequired ?? null,
      requiredRankName: avatar.rankRequired ? getRank(avatar.rankRequired)?.name ?? avatar.rankRequired : null,
      currentRank: rank,
      available: isAvatarUnlocked(avatar.id, rank),
      locked: !isAvatarUnlocked(avatar.id, rank),
      imagePath: avatar.imagePath ?? null,
    }));
  },
  async getSettings() {
    await delay(100);
    const userId = requireMockSession();
    return mockSettings.get(userId) ?? defaultMockSettings();
  },
  async updateSettings(data) {
    await delay(120);
    const userId = requireMockSession();
    const current = mockSettings.get(userId) ?? defaultMockSettings();
    const next = userSettingsSchema.parse({
      ...current,
      ...data,
      notifications: { ...current.notifications, ...(data.notifications || {}) },
    });
    mockSettings.set(userId, next);
    if (data.showOnline !== undefined) {
      currentUser = { ...currentUser, presence: data.showOnline ? 'online' : 'offline' };
    }
    if (data.showBirthday !== undefined) {
      currentUser = { ...currentUser, showBirthday: data.showBirthday };
    }
    return next;
  },
  async listSessionDevices() {
    await delay(100);
    const userId = requireMockSession();
    const sessions = mockSessionsByUser.get(userId) ?? [];
    return sessions.map((session, i) => ({
      id: session.id,
      createdAt: session.createdAt,
      lastUsedAt: session.lastUsedAt,
      expiresAt: session.expiresAt,
      current: session.current,
      device: i === 0 ? 'MacBook Pro' : 'Windows PC',
      browser: i === 0 ? 'Chrome 126' : 'Firefox 127',
    })) as SessionDevice[];
  },
  async startEmailChange(email) {
    await delay(120);
    requireMockSession();
    mockPendingEmail.set(currentUser.id, email);
    return { ok: true } as const;
  },
  async verifyEmailChange(code) {
    await delay(120);
    const userId = requireMockSession();
    const pending = mockPendingEmail.get(userId);
    if (!pending || code.length < 4)
      throw new ClientApiError({ code: 'validation_failed', message: 'Invalid code' });
    const account = mockAccounts.find((a) => a.user.id === userId);
    if (account) account.email = pending;
    mockPendingEmail.delete(userId);
    return { ok: true } as const;
  },
  // PROPOSED: settings redesign
  async sendFeedback(data) {
    await delay(150);
    requireMockSession();
    void data;
    return { ok: true } as const;
  },
  // PROPOSED: settings redesign
  async deleteAccount(username) {
    await delay(200);
    const userId = requireMockSession();
    if (username.replace(/^#/, '').toLowerCase() !== currentUser.username.toLowerCase()) {
      throw new ClientApiError({ code: 'validation_failed', message: 'Username does not match' });
    }
    mockSessionsByUser.set(userId, []);
    mockAuthenticatedUserId = null;
    if (typeof window !== 'undefined') await clearSession();
    return { ok: true } as const;
  },
  // PROPOSED: settings redesign
    async setCommunityNotification(communityId, value) {
    await delay(80);
    requireMockSession();
    mockCommunityNotifications.set(communityId, value);
    return { ok: true } as const;
  },
  async setCommunityAllNotification(communityId, notifyAll) {
    await delay(80);
    requireMockSession();
    mockCommunityAllNotifications.set(communityId, notifyAll);
    return { ok: true } as const;
  },
  async cardPermissions(assetId) {
    await delay(60);
    const a = assetById(assetId);
    const c = a ? communityById(a.communityId) : undefined;
    const role = c ? roleIn(c.id) : null;
    const staff = role === 'owner' || role === 'admin';
    return {
      canCreateCard: Boolean(role && a?.permissions.canPost.includes(role) && (staff || c?.allowMemberCards !== false)),
      canUseAll: Boolean(role && (staff || c?.allowMemberAll !== false)),
      memberCount: c?.memberCount ?? 0,
    };
  },
  async uploadCardAttachment(file) {
    await delay(150);
    const kind: 'image' | 'file' = file.type.startsWith('image/') ? 'image' : 'file';
    const url = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : '/mock/attachment';
    const att = { id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, kind, name: file.name, sizeBytes: file.size, mime: file.type || 'application/octet-stream', url, ...(kind === 'image' ? { thumbUrl: url, displayUrl: url } : {}) };
    mockStagedAttachments.set(att.id, att);
    return att;
  },
  async createCard(assetId, data) {
    await delay(150);
    const a = assetById(assetId);
    const c = a ? communityById(a.communityId) : undefined;
    const attachments = (data.attachmentIds ?? []).filter((id) => mockStagedAttachments.has(id)).map((id) => mockStagedAttachments.get(id)!);
    for (const id of data.attachmentIds ?? []) mockStagedAttachments.delete(id);
    const p: Post = {
      id: `p_${Date.now()}`,
      assetId,
      authorId: currentUser.id,
      authorUsername: currentUser.username,
      authorAvatar: currentUser.avatar,
      rank: currentUser.rank ?? 'nobis',
      content: `${data.title}\n${data.body}`,
      createdAt: new Date().toISOString(),
      communityId: c?.id,
      communityName: c?.name,
      communitySlug: c?.slug,
      assetName: a?.name,
      assetSlug: a?.slug,
      kind: 'card',
      card: { tone: data.tone, title: data.title, body: data.body, attachments: attachments as never, art: data.art ?? null, ctaLabel: data.ctaLabel ?? null, ctaUrl: data.ctaUrl ?? null },
      mentionsAll: /(?:^|[^A-Za-z0-9_])@all(?![A-Za-z0-9_-])/i.test(`${data.title} ${data.body}`) && (roleIn(c?.id || '') === 'owner' || roleIn(c?.id || '') === 'admin' || c?.allowMemberAll !== false),
      reactions: [],
    };
    const taggedIds = resolveMentionIds('asset', assetId, `${data.title}\n${data.body}`);
    if (taggedIds.length) {
      p.mentionedUserIds = taggedIds;
      recordMentions('asset', assetId, p.id, p.createdAt, taggedIds);
    }
    posts.push(p);
    return p;
  },
  // PROPOSED: not in backend doc
  async createCommunity(data) {
    await delay(220);
    const id = `c_${Date.now()}`;
    const slug = (data.name || 'new')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const c: Community = {
      id,
      slug,
      name: data.name || 'New cluster',
      blurb: data.blurb || '',
      description: data.description || undefined,
      guidelines: data.guidelines || undefined,
      memberCount: 1,
      category: data.category || 'Web2',
      categories: [data.category || 'Web2'],
      schoolName: data.schoolName || currentUser.schoolName || 'FUT Minna',
      avatar: (data.name || 'NC').slice(0, 2).toUpperCase(),
      tags: [],
      roles: [],
      members: [],
      unreadCount: 0,
      mentions: 0,
      joined: true,
      role: 'owner',
      isPublic: true,
      joinPolicy: data.joinPolicy || 'open',
      iconVersion: 1,
      onlineCount: 1,
      allowMemberCards: true,
      allowMemberAll: true,
      notifyAll: true,
    };
    communitiesState.push(c);
    memberships[id] = [{ userId: currentUser.id, role: 'owner' }];
    DEFAULT_ASSETS.forEach((entry, i) => assets.push(assetFromCatalog(id, entry, i)));
    return { community: withCommunityState(c), assets: visibleAssets(id) };
  },
  async uploadCommunityImage(id, kind, file) {
    await delay(120);
    const community = communityById(id);
    if (!community) throw new ClientApiError({ code: 'NOT_FOUND', message: 'Cluster not found' });
    const url = typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(file)
      : '/mock/community-image.webp';
    if (kind === 'icon') {
      community.iconUrl = url;
      community.iconThumbUrl = url;
      community.iconVersion = (community.iconVersion ?? 1) + 1;
      return { kind, iconUrl: url, iconThumbUrl: url, iconVersion: community.iconVersion };
    }
    community.bannerUrl = url;
    return { kind, bannerUrl: url };
  },
  // PROPOSED: not in backend doc
  async getCommunity(id) {
    await delay(100);
    const c = communityById(id);
    if (!c) throw new ClientApiError({ code: 'NOT_FOUND', message: 'Cluster not found' });
    const role = roleIn(c.id);
    if (c.isPublic === false && !role)
      throw new ClientApiError({ code: 'FORBIDDEN', message: 'This cluster is private' });
    const detail: CommunityDetail = {
      community: withCommunityState(c),
      assets: visibleAssets(c.id),
    };
    return detail;
  },
  async updateCommunity(id, data) {
    await delay(120);
    const community = communityById(id);
    if (!community || !['owner', 'admin'].includes(roleIn(community.id) || '')) {
      throw new ClientApiError({ code: 'community_forbidden', message: 'You cannot manage this cluster' });
    }
    Object.assign(community, data);
    return { community: withCommunityState(community), assets: visibleAssets(community.id) };
  },
  async updateCommunityMember(id, userId, data) {
    await delay(100);
    const community = communityById(id);
    if (!community || roleIn(community.id) !== 'owner') {
      throw new ClientApiError({ code: 'community_forbidden', message: 'Only the owner can change admin roles' });
    }
    const target = memberships[community.id]?.find(member => member.userId === userId);
    if (!target || target.role === 'owner') {
      throw new ClientApiError({ code: 'not_found', message: 'Member not found' });
    }
    target.role = data.role;
    return { ok: true };
  },
  async removeCommunityMember(id, userId) {
    await delay(100);
    const community = communityById(id);
    const actorRole = community ? roleIn(community.id) : null;
    const target = memberships[id]?.find(member => member.userId === userId);
    if (!community || !target || !['owner', 'admin'].includes(actorRole || '') ||
      target.role === 'owner' || (actorRole === 'admin' && target.role !== 'member')) {
      throw new ClientApiError({ code: 'community_forbidden', message: 'You cannot remove this member' });
    }
    memberships[id] = memberships[id].filter(member => member.userId !== userId);
    community.memberCount = Math.max(0, community.memberCount - 1);
    return { ok: true };
  },
  async transferCommunityOwnership(id, userId) {
    await delay(100);
    const community = communityById(id);
    const members = community ? memberships[community.id] : undefined;
    const currentOwner = members?.find(member => member.userId === currentUser.id && member.role === 'owner');
    const nextOwner = members?.find(member => member.userId === userId);
    if (!community || !currentOwner || !nextOwner || userId === currentUser.id) {
      throw new ClientApiError({ code: 'community_forbidden', message: 'Ownership could not be transferred' });
    }
    currentOwner.role = 'member';
    nextOwner.role = 'owner';
    return { ok: true };
  },
  async deleteCommunity(id) {
    await delay(100);
    const community = communityById(id);
    if (!community || roleIn(community.id) !== 'owner') {
      throw new ClientApiError({ code: 'community_forbidden', message: 'Only the owner can delete this cluster' });
    }
    community.isPublic = false;
    return { ok: true, scheduledFor: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString() };
  },
  async listCommunityInvites(id) {
    await delay(80);
    const community = communityById(id);
    if (!community || !['owner', 'admin'].includes(roleIn(community.id) || '')) {
      throw new ClientApiError({ code: 'community_forbidden', message: 'You cannot manage invites' });
    }
    return {
      items: [...mockCommunityInvites.values()]
        .filter(invite => invite.communityId === community.id && !invite.revoked && Date.parse(invite.expiresAt) > Date.now())
        .map(({ id: inviteId, maxUses, uses, expiresAt, createdAt }) => ({
          id: inviteId,
          maxUses,
          uses,
          expiresAt,
          createdAt,
        })),
    };
  },
  async createCommunityInvite(id, data) {
    await delay(80);
    const community = communityById(id);
    if (!community || !['owner', 'admin'].includes(roleIn(community.id) || '')) {
      throw new ClientApiError({ code: 'community_forbidden', message: 'You cannot create invites' });
    }
    const now = new Date();
    const invite = {
      id: `mock-invite-${Date.now()}`,
      code: typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID().replaceAll('-', '')
        : `mock-${Date.now()}`,
      communityId: community.id,
      expiresAt: new Date(now.getTime() + (data?.expiresIn ?? 7 * 24 * 60 * 60) * 1000).toISOString(),
      createdAt: now.toISOString(),
      maxUses: data?.maxUses ?? null,
      uses: 0,
      revoked: false,
    };
    mockCommunityInvites.set(invite.id, invite);
    return { id: invite.id, code: invite.code, expiresAt: invite.expiresAt, maxUses: invite.maxUses };
  },
  async revokeCommunityInvite(id, inviteId) {
    await delay(80);
    const community = communityById(id);
    const invite = mockCommunityInvites.get(inviteId);
    if (!community || !invite || invite.communityId !== community.id ||
      !['owner', 'admin'].includes(roleIn(community.id) || '')) {
      throw new ClientApiError({ code: 'not_found', message: 'Active invite not found' });
    }
    invite.revoked = true;
    return { ok: true };
  },
  async previewCommunityInvite(code) {
    await delay(80);
    const invite = [...mockCommunityInvites.values()].find(item => item.code === code && !item.revoked);
    const community = invite ? communityById(invite.communityId) : undefined;
    if (!invite || !community || Date.parse(invite.expiresAt) <= Date.now()) {
      throw new ClientApiError({ code: 'not_found', message: 'Invite not found or expired' });
    }
    return {
      id: invite.id,
      community: {
        id: community.id,
        slug: community.slug,
        name: community.name,
        avatar: community.avatar,
        memberCount: community.memberCount,
      },
      expiresAt: invite.expiresAt,
    };
  },
  async acceptCommunityInvite(code) {
    await delay(100);
    const invite = [...mockCommunityInvites.values()].find(item => item.code === code && !item.revoked);
    const community = invite ? communityById(invite.communityId) : undefined;
    if (!invite || !community || Date.parse(invite.expiresAt) <= Date.now()) {
      throw new ClientApiError({ code: 'not_found', message: 'Invite not found or expired' });
    }
    if (invite.maxUses !== null && invite.uses >= invite.maxUses) {
      throw new ClientApiError({ code: 'not_found', message: 'Invite has reached its use limit' });
    }
    requireMockSession();
    if (!roleIn(community.id)) {
      memberships[community.id] = [...(memberships[community.id] || []), { userId: currentUser.id, role: 'member' }];
      community.memberCount += 1;
    }
    invite.uses += 1;
    return { ok: true, membership: { role: 'member', status: 'active' }, memberCount: community.memberCount };
  },
  // PROPOSED: not in backend doc
  async joinCommunity(id, acceptRulesVersion) {
    await delay(120);
    const c = communityById(id);
    if (!c) throw new ClientApiError({ code: 'NOT_FOUND', message: 'Cluster not found' });
    if (mockRulesRequired[c.id]) {
      const version = mockRulesVersion[c.id] ?? 0;
      const agreed = mockRuleAgreements.get(`${c.id}:${currentUser.id}`) ?? 0;
      if (acceptRulesVersion !== version && agreed < version) {
        throw new ClientApiError({ code: 'RULES_AGREEMENT_REQUIRED', message: 'Accept the cluster rules to join' });
      }
      mockRuleAgreements.set(`${c.id}:${currentUser.id}`, version);
    }
    if (!roleIn(c.id)) {
      memberships[c.id] = [
        ...(memberships[c.id] || []),
        { userId: currentUser.id, role: 'member' },
      ];
      c.memberCount += 1;
      currentUser = {
        ...currentUser,
        joinedCommunitySlugs: [...(currentUser.joinedCommunitySlugs || []), c.slug],
      };
    }
    return { ok: true, membership: { role: 'member', status: 'active' }, memberCount: c.memberCount };
  },
  // PROPOSED: not in backend doc
  async leaveCommunity(id) {
    await delay(120);
    const c = communityById(id);
    if (!c) throw new ClientApiError({ code: 'NOT_FOUND', message: 'Cluster not found' });
    memberships[c.id] = (memberships[c.id] || []).filter((m) => m.userId !== currentUser.id);
    c.memberCount = Math.max(0, c.memberCount - 1);
    currentUser = {
      ...currentUser,
      joinedCommunitySlugs: (currentUser.joinedCommunitySlugs || []).filter((s) => s !== c.slug),
    };
    return { ok: true };
  },
  // PROPOSED: not in backend doc
  async listCommunityMembers(id) {
    await delay(100);
    const c = communityById(id);
    if (!c) throw new ClientApiError({ code: 'NOT_FOUND', message: 'Cluster not found' });
    const rows: CommunityMember[] = (memberships[c.id] || []).map((m) => {
      const u = users.find((x) => x.id === m.userId);
      return {
        id: m.userId,
        username: u?.username || m.userId,
        rank: u?.rank ?? 'nobis',
        role: m.role,
        presence: effectiveMockPresence(m.userId),
      };
    });
    const byName = (a: CommunityMember, b: CommunityMember) => a.username.localeCompare(b.username);
    const owners = rows.filter((r) => r.role === 'owner').sort(byName);
    const admins = rows.filter((r) => r.role === 'admin').sort(byName);
    const rest = rows.filter((r) => r.role === 'member');
    return {
      owners,
      admins,
      online: rest.filter((r) => r.presence === 'online').sort(byName),
      offline: rest.filter((r) => r.presence !== 'online').sort(byName),
    } satisfies CommunityMembers;
  },
  // PROPOSED: not in backend doc
  async myCommunities() {
    await delay(80);
    const userId = requireMockSession();
    if (userId !== currentUser.id)
      throw new ClientApiError({ code: 'unauthenticated', message: 'Sign in to continue' });
    return communitiesState
      .filter((c) => roleIn(c.id))
      .map((c) => {
        const communityAssets = visibleAssets(c.id);
        return {
          ...withCommunityState(c),
          unreadCount: communityAssets.reduce((sum, asset) => sum + (asset.unreadCount || 0), 0),
          mentions: communityAssets.reduce((sum, asset) => sum + (asset.mentions || 0), 0),
        };
      });
  },
  // PROPOSED: not in backend doc
  async exploreCommunities(params) {
    await delay(140);
    const q = (params?.q || '').trim().toLowerCase();
    const category = (params?.category || '').trim();
    let list = communitiesState.filter((c) => c.isPublic !== false);
    if (q)
      list = list.filter(
        (c) => c.name.toLowerCase().includes(q) || (c.blurb || '').toLowerCase().includes(q)
      );
    if (category && category !== 'All') {
      if (category === 'My school')
        list = list.filter((c) => c.schoolName === currentUser.schoolName);
      else
        list = list.filter((c) =>
          (c.categories || [c.category]).some((x) => x.toLowerCase() === category.toLowerCase())
        );
    }
    if (params?.school) list = list.filter((c) => c.schoolName === params.school);
    if (params?.sort === 'new') list = [...list].reverse();
    else list = [...list].sort((a, b) => b.memberCount - a.memberCount);
    const out: ExploreCommunity[] = list.map((c) => ({
      ...withCommunityState(c),
      relation: roleIn(c.id) ? 'member' : 'none',
    }));
    return paginate(out);
  },

  // PROPOSED: not in backend doc
  async getAssetCatalog() {
    await delay(80);
    return [...DEFAULT_ASSETS, ...ASSET_CATALOG] as AssetCatalogEntry[];
  },
  // PROPOSED: not in backend doc
  async listCommunityAssets(communitySlug) {
    await delay(80);
    const c = communityById(communitySlug);
    if (!c) throw new ClientApiError({ code: 'NOT_FOUND', message: 'Cluster not found' });
    return groupedAssets(c.id);
  },
  // PROPOSED: not in backend doc
  async addAsset(communityId, catalogKey) {
    await delay(140);
    const c = communityById(communityId);
    if (!c) throw new ClientApiError({ code: 'NOT_FOUND', message: 'Cluster not found' });
    if (!canManageAssets(c.id))
      throw new ClientApiError({
        code: 'FORBIDDEN',
        message: 'Only cluster owners and admins can add assets',
      });
    const entry = [...DEFAULT_ASSETS, ...ASSET_CATALOG].find((a) => a.key === catalogKey);
    if (!entry || entry.isDefault)
      throw new ClientApiError({ code: 'NOT_FOUND', message: 'Unknown asset' });
    if (assets.some((a) => a.communityId === c.id && a.catalogKey === catalogKey))
      throw new ClientApiError({ code: 'CONFLICT', message: 'Asset already exists' });
    const a: Asset = {
      ...assetFromCatalog(c.id, entry, allCommunityAssets(c.id).length),
      id: `${c.id}-${entry.key}-${Date.now()}`,
    };
    assets.push(a);
    return a;
  },
  async createCommunityAsset(communityId, data) {
    await delay(120);
    const c = communityById(communityId);
    if (!c || !canManageAssets(c.id)) {
      throw new ClientApiError({ code: 'community_forbidden', message: 'Only owners and admins can add assets' });
    }
    const communityAssets = allCommunityAssets(c.id);
    if (communityAssets.filter(asset => !asset.isDefault).length >= 20) {
      throw new ClientApiError({ code: 'asset_limit_reached', message: 'A cluster can have at most 20 custom assets' });
    }
    if (communityAssets.some(asset => asset.slug === data.name)) {
      throw new ClientApiError({ code: 'already_exists', message: 'An asset with that name already exists' });
    }
    const asset: Asset = {
      id: `${c.id}-custom-${Date.now()}`,
      communityId: c.id,
      catalogKey: `custom:${data.name}`,
      name: data.name,
      slug: data.name,
      kind: data.kind,
      category: data.category,
      ...(data.icon ? { icon: data.icon } : {}),
      permissions: data.permissions,
      isDefault: false,
      order: communityAssets.length,
      hiddenFromMembers: false,
      locked: !data.permissions.canPost.includes('member'),
      unreadCount: 0,
      mentions: 0,
      lastReadPostId: null,
    };
    assets.push(asset);
    return asset;
  },
  async updateCommunityAsset(assetId, data) {
    await delay(100);
    const asset = assetById(assetId);
    if (!asset || !canManageAssets(asset.communityId)) {
      throw new ClientApiError({ code: 'community_forbidden', message: 'You cannot manage this asset' });
    }
    if (asset.isDefault && data.name) {
      throw new ClientApiError({ code: 'asset_protected', message: 'Default assets cannot be renamed' });
    }
    const updated = {
      ...asset,
      ...(data.name ? { name: data.name, slug: data.name } : {}),
      ...(data.permissions ? { permissions: data.permissions } : {}),
      ...('icon' in data ? { icon: data.icon ?? undefined } : {}),
    };
    assets = assets.map(item => item.id === assetId ? updated : item);
    return updated;
  },
  // PROPOSED: not in backend doc
  async reorderCommunityAssets(communitySlug, assetIds) {
    await delay(80);
    const c = communityById(communitySlug);
    if (!c) throw new ClientApiError({ code: 'NOT_FOUND', message: 'Cluster not found' });
    if (!canManageAssets(c.id))
      throw new ClientApiError({
        code: 'FORBIDDEN',
        message: 'Only cluster owners and admins can reorder assets',
      });
    const current = allCommunityAssets(c.id);
    const ids = new Set(assetIds);
    if (ids.size !== current.length || current.some((asset) => !ids.has(asset.id)))
      throw new ClientApiError({
        code: 'VALIDATION_FAILED',
        message: 'Asset order must include every asset exactly once',
      });
    const defaultIds = DEFAULT_ASSETS.map(
      (entry) => current.find((asset) => asset.catalogKey === entry.key)!.id
    );
    if (assetIds.filter((id) => defaultIds.includes(id)).join('|') !== defaultIds.join('|'))
      throw new ClientApiError({
        code: 'VALIDATION_FAILED',
        message: 'Default assets cannot be reordered',
      });
    assets = assets.map((asset) => {
      const order = asset.communityId === c.id ? assetIds.indexOf(asset.id) : -1;
      return order < 0 ? asset : { ...asset, order };
    });
    return groupedAssets(c.id);
  },
  // PROPOSED: not in backend doc
  async deleteAsset(assetId) {
    await delay(120);
    const a = assetById(assetId);
    if (!a) throw new ClientApiError({ code: 'NOT_FOUND', message: 'Asset not found' });
    if (a.isDefault)
      throw new ClientApiError({ code: 'FORBIDDEN', message: 'Default assets cannot be deleted' });
    if (!canManageAssets(a.communityId))
      throw new ClientApiError({
        code: 'FORBIDDEN',
        message: 'Only cluster owners and admins can remove assets',
      });
    assets = assets.filter((x) => x.id !== a.id);
    posts = posts.filter((p) => p.assetId !== a.id);
    items = items.filter((item) => item.assetId !== a.id);
    projects = projects.filter((project) => project.assetId !== a.id);
    campaignState = campaignState.filter((campaign) => campaign.assetId !== a.id);
    return { ok: true };
  },
  // PROPOSED: not in backend doc
  async updateAssetPermissions(assetId, permissions) {
    await delay(120);
    const a = assetById(assetId);
    if (!a) throw new ClientApiError({ code: 'NOT_FOUND', message: 'Asset not found' });
    if (!['owner', 'admin'].includes(roleIn(a.communityId) || ''))
      throw new ClientApiError({
        code: 'FORBIDDEN',
        message: 'Only cluster owners and admins can edit asset permissions',
      });
    assets = assets.map((asset) => (asset.id === assetId ? { ...asset, permissions } : asset));
    return { ...a, permissions };
  },
  // PROPOSED: not in backend doc
  async markAssetRead(assetId) {
    await delay(60);
    assets = assets.map((a) =>
      a.id === assetId
        ? {
            ...a,
            unreadCount: 0,
            lastReadPostId: posts.filter((p) => p.assetId === assetId).at(-1)?.id || null,
          }
        : a
    );
    return { ok: true };
  },

  // PROPOSED: not in backend doc
  async listMentions(scope, roomId) {
    await delay(60);
    if (scope === 'asset' && !assetById(roomId))
      throw new ClientApiError({ code: 'NOT_FOUND', message: 'Asset not found' });
    if (scope === 'dm' && !conversationsState.some((conversation) => conversation.id === roomId))
      throw new ClientApiError({ code: 'NOT_FOUND', message: 'Conversation not found' });
    return unseenMentions(scope, roomId).map(({ messageId, seq, createdAt }) =>
      mentionRecordSchema.parse({ messageId, seq, createdAt })
    );
  },
  // PROPOSED: not in backend doc
  async markMentionsSeen(scope, roomId, data) {
    const request = mentionSeenRequestSchema.parse(data);
    await delay(40);
    const ids =
      'all' in request
        ? unseenMentions(scope, roomId).map((mention) => mention.messageId)
        : request.messageIds;
    for (const mention of mockMentions) {
      if (
        mention.scope === scope &&
        mention.roomId === roomId &&
        mention.userId === currentUser.id &&
        ids.includes(mention.messageId)
      ) {
        seenMockMentions.add(mentionKey(scope, roomId, mention.messageId, mention.userId));
      }
    }
    return apiOkResponseSchema.parse({ ok: true });
  },
  // PROPOSED: not in backend doc
  async mentionableMembers(scope, roomId, params) {
    const query = mentionableQuerySchema.parse(params || {});
    await delay(80);
    const candidates = mentionableCandidates(scope, roomId);
    const normalizedQuery = (query.q || '').replace(/^#/, '').trim().toLowerCase();
    const candidateRank = new Map(candidates.map((member, index) => [member.id, index]));
    const ranked = candidates
      .filter((member) => member.id !== currentUser.id)
      .filter(
        (member) =>
          !blocked.some((entry) => entry.id === member.id || entry.username === member.username)
      )
      .filter(
        (member) => !normalizedQuery || member.username.toLowerCase().includes(normalizedQuery)
      )
      .map((member) => ({
        member,
        prefix: !normalizedQuery || member.username.toLowerCase().startsWith(normalizedQuery),
      }))
      .sort(
        (a, b) =>
          Number(b.prefix) - Number(a.prefix) ||
          (normalizedQuery
            ? a.member.username.localeCompare(b.member.username)
            : (candidateRank.get(a.member.id) ?? 0) - (candidateRank.get(b.member.id) ?? 0))
      );
    const offset = Math.max(0, Number.parseInt(query.cursor || '0', 10) || 0);
    const limit = query.limit || 20;
    const page = ranked.slice(offset, offset + limit).map((entry) => entry.member);
    return mentionableMembersPageSchema.parse({
      items: page,
      nextCursor: offset + page.length < ranked.length ? String(offset + page.length) : null,
    });
  },

  async listPosts(assetId, opts) {
    await delay(100);
    const itemsOut = afterFilter(
      posts
        .filter((p) => p.assetId === assetId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)),
      opts?.after
    ).map((p) => ({ ...p, authorAvatar: p.authorAvatar ?? users.find((u) => u.id === p.authorId)?.avatar }));
    return paginate(itemsOut);
  },
  async listEvents(assetId) {
    await delay(100);
    return { items: [], page: { next: null, prev: null } };
  },
  async createEvent(assetId, data) {
    await delay(100);
    return { id: `e_${Date.now()}`, title: data.title, startsAt: data.startsAt };
  },
  async updateEvent(eventId, data) {
    await delay(100);
    return { ok: true };
  },
  async cancelEvent(eventId) {
    await delay(100);
    return { ok: true };
  },
  async deleteEvent(eventId) {
    await delay(100);
    return { ok: true };
  },
  async rsvpEvent(eventId, state) {
    await delay(100);
    return { ok: true };
  },
  async createPost(assetId, data) {
    await delay(120);
    const a = assetById(assetId);
    const c = a ? communityById(a.communityId) : undefined;
    const p: Post = {
      id: `p_${Date.now()}`,
      assetId,
      authorId: currentUser.id,
      authorUsername: currentUser.username,
      authorAvatar: currentUser.avatar,
      rank: currentUser.rank ?? 'nobis',
      content: data.content,
      createdAt: new Date().toISOString(),
      media: data.media,
      attachments: (data.mediaIds ?? []).filter((id) => mockStagedAttachments.has(id)).map((id) => mockStagedAttachments.get(id)!) as never,
      communityId: c?.id,
      communityName: c?.name,
      communitySlug: c?.slug,
      assetName: a?.name,
      assetSlug: a?.slug,
      replyToId: data.replyToId,
      replyPreview: data.replyPreview,
      mentionsAll: /(?:^|[^A-Za-z0-9_])@all(?![A-Za-z0-9_-])/i.test(data.content) && (roleIn(c?.id || '') === 'owner' || roleIn(c?.id || '') === 'admin' || c?.allowMemberAll !== false),
    };
    if (/(?:^|[^A-Za-z0-9_])@all(?![A-Za-z0-9_-])/i.test(data.content)) {
      const staff = c && (roleIn(c.id) === 'owner' || roleIn(c.id) === 'admin');
      const allowed = staff || c?.allowMemberAll !== false;
      if (allowed) {
        const mine = posts.filter(x => x.authorId === currentUser.id && x.mentionsAll && x.communityId === c?.id);
        const hour = mine.filter(x => Date.now() - Date.parse(x.createdAt) < 3_600_000).length;
        const day = mine.filter(x => Date.now() - Date.parse(x.createdAt) < 86_400_000).length;
        if (staff && hour >= 10) throw new ClientApiError({ code: 'all_rate_limited', message: 'You can use @all 10 times per hour here' });
        if (!staff && hour >= 1) throw new ClientApiError({ code: 'all_rate_limited', message: 'You can use @all once per hour here' });
        if (!staff && day >= 3) throw new ClientApiError({ code: 'all_rate_limited', message: 'You can use @all up to 3 times a day here' });
      }
    }
    const taggedIds = resolveMentionIds('asset', assetId, data.content);
    if (taggedIds.length) {
      p.mentionedUserIds = taggedIds;
      recordMentions('asset', assetId, p.id, p.createdAt, taggedIds);
    }
    posts.push(p);
    return p;
  },
  // PROPOSED: not in backend doc
  async listItems(assetId) {
    await delay(100);
    return items
      .filter((i) => i.assetId === assetId)
      .sort(
        (a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.createdAt.localeCompare(a.createdAt)
      );
  },
  // PROPOSED: not in backend doc
  async createItem(assetId, data) {
    await delay(120);
    const item: AssetItem = {
      id: `i_${Date.now()}`,
      assetId,
      title: data.title || 'Untitled',
      description: data.description,
      date: data.date,
      place: data.place,
      link: data.link,
      createdAt: new Date().toISOString(),
      createdBy: currentUser.id,
    };
    items.push(item);
    return item;
  },
  // PROPOSED: not in backend doc
  async deleteItem(assetId, itemId) {
    await delay(80);
    items = items.filter((i) => !(i.id === itemId && i.assetId === assetId));
    return { ok: true };
  },
  async signUpload(_data: UploadSignRequest): Promise<UploadSignResponse> {
    void _data;
    await delay(120);
    return {
      signature: 'mock',
      timestamp: Date.now(),
      cloudName: 'demo',
      apiKey: 'mock',
      folder: 'square',
    };
  },

  // PROPOSED: not in backend doc
  async listProjects(assetId) {
    await delay(100);
    return projects.filter((p) => p.assetId === assetId);
  },
  // PROPOSED: not in backend doc
  async createProject(assetId, data) {
    await delay(120);
    const p: Project = {
      id: `pr_${Date.now()}`,
      assetId,
      title: data.title || 'Untitled project',
      status: data.status || 'idea',
      description: data.description || '',
      needs: data.needs || [],
      teamCount: 1,
      team: [{ id: currentUser.id, username: currentUser.username }],
      milestones: [],
      rolesNeeded: data.rolesNeeded || [],
      updates: [],
    };
    projects.push(p);
    return p;
  },
  // PROPOSED: not in backend doc
  async listCampaigns(assetId) {
    await delay(100);
    return campaignState.filter((c) => c.assetId === assetId);
  },
  // PROPOSED: not in backend doc
  async getProfile(username) {
    await delay(120);
    const u = users.find((x) => x.username === username);
    if (!u) throw new ClientApiError({ code: 'NOT_FOUND', message: 'User not found' });
    const joined = communitiesState.filter((c) => roleFor(c.id, username));
    const myCommunities = new Set(communitiesState.filter((c) => roleIn(c.id)).map((c) => c.id));
    const inCommonCount = joined.filter((c) => myCommunities.has(c.id)).length;
    const mutualAvatars = joined
      .filter((c) => myCommunities.has(c.id))
      .flatMap((c) => (memberships[c.id] || []).map((m) => m.userId))
      .filter((id, i, arr) => arr.indexOf(id) === i)
      .filter((id) => id !== currentUser.id)
      .map((id) => {
        const uu = users.find((x) => x.id === id);
        return {
          id: uu?.id || id,
          username: uu?.username || id,
          rank: uu?.rank ?? 'nobis',
          avatar: uu?.avatar,
        };
      })
      .slice(0, 3);
    const badgePins = (u.badgeIds || []).slice(0, 5);
    const featuredProjectId =
      (u.skills || []).length > 0
        ? projects.find((p) => p.team.some((t) => t.username === username))?.id
        : undefined;
    const profile: Profile = {
      ...u,
      projects: projects.filter((p) => p.team.some((t) => t.username === username)),
      campaigns: campaignState.filter((c) => c.leaderboard.some((l) => l.username === username)),
      badges: badges.filter((b) => (u.badgeIds || []).includes(b.id)),
      communitiesJoined: joined.length,
      joinedCommunities: joined.map(withCommunityState),
      relations: {
        blocked: blocked.some((b) => b.username === username),
        blockedBy: false,
        inCommonCount,
      },
      stats: {
        communities: joined.length,
        badges: (u.badgeIds || []).length,
        projects: projects.filter((p) => p.team.some((t) => t.username === username)).length,
      },
      badgePins,
      featuredProjectId,
      mutualAvatars,
      ...(effectiveMockPresence(u.id) ? { presence: effectiveMockPresence(u.id) } : {}),
    };
    return profile;
  },

  async getPublicRank(username) {
    await delay(60);
    const u = users.find((x) => x.username === username);
    if (!u) throw new ClientApiError({ code: 'NOT_FOUND', message: 'User not found' });
    let h = 0;
    for (let i = 0; i < username.length; i++) h = (h * 31 + username.charCodeAt(i)) | 0;
    const idx = Math.abs(h) % RANKS.length;
    return { rank: u.rank ?? RANKS[idx].key };
  },
  async getMyRank() {
    await delay(80);
    const demo =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('demo')
        : null;
    const currentKey = demo === 'nobis' ? 'nobis' : demo === 'infinity' ? 'infinity' : 'pioneer';
    const current = RANKS.find((r) => r.key === currentKey)!;
    const currentPos = current.position;
    const xpTotal = currentKey === 'infinity' ? 50000 : currentKey === 'nobis' ? 0 : 1737;
    const next = RANKS.find((r) => r.position === currentPos + 1) ?? null;
    const nextMin = next ? (MOCK_MIN_XP[next.key] ?? 0) : null;
    const span = next ? nextMin! - (MOCK_MIN_XP[current.key] ?? 0) : 0;
    const into = xpTotal - (MOCK_MIN_XP[current.key] ?? 0);
    const ladder = RANKS.map((r) => {
      const state: 'achieved' | 'current' | 'next' | 'locked' =
        r.position < currentPos
          ? 'achieved'
          : r.position === currentPos
            ? 'current'
            : next && r.position === next.position
              ? 'next'
              : 'locked';
      const achieved = state === 'achieved' || state === 'current';
      return {
        key: r.key,
        position: r.position,
        minXp: MOCK_MIN_XP[r.key] ?? 0,
        state,
        achievedAt: achieved
          ? new Date(Date.UTC(2026, 10, 12 - (currentPos - r.position))).toISOString()
          : null,
        xpAtAchievement: achieved ? (MOCK_MIN_XP[r.key] ?? 0) : null,
        xpRemaining:
          state === 'locked' || state === 'next'
            ? Math.max(0, (MOCK_MIN_XP[r.key] ?? 0) - xpTotal)
            : null,
      };
    });
    return {
      rank: current.key,
      position: current.position,
      xpTotal,
      currentRankMinXp: MOCK_MIN_XP[current.key] ?? 0,
      nextRank: next?.key ?? null,
      nextRankMinXp: nextMin,
      xpToNext: next ? Math.max(0, nextMin! - xpTotal) : null,
      progressPercent: !next
        ? 100
        : span <= 0
          ? 100
          : Math.max(0, Math.min(100, Math.round((into / span) * 100))),
      isMaxRank: !next,
      achievedAt: null,
      frozen: false,
      lastCelebratedRank: null,
      ladder,
    };
  },
  async markRankSeen() {
    await delay(40);
    return { rank: 'pioneer' };
  },

  // PROPOSED: not in backend doc
  async listConversations() {
    await delay(100);
    return conversationsState
      .filter((conversation) => !hiddenConversations.has(conversation.id))
      .map(summarizeConversation)
      .sort((a, b) => (b.lastMessageAt || '').localeCompare(a.lastMessageAt || ''));
  },
  // PROPOSED: not in backend doc
  async getOrCreateConversation(username) {
    await delay(120);
    const user = users.find((candidate) => candidate.username.toLowerCase() === username.replace(/^#/, '').toLowerCase());
    if (!user) throw new ClientApiError({ code: 'not_found', message: 'User not found' }, 404);
    if (user.id === currentUser.id) throw new ClientApiError({ code: 'cannot_message_self', message: 'You cannot message yourself' }, 422);
    if (blocked.some((entry) => entry.id === user.id || entry.username.toLowerCase() === user.username.toLowerCase())) {
      throw new ClientApiError({ code: 'dm_blocked', message: "You can't message this user" }, 403);
    }
    const targetSettings = mockSettings.get(user.id) ?? defaultMockSettings();
    const sharesCommunity = Object.values(memberships).some((members) =>
      members.some((member) => member.userId === currentUser.id)
      && members.some((member) => member.userId === user.id)
    );
    if (targetSettings.dmPolicy === 'none' || (targetSettings.dmPolicy === 'communities' && !sharesCommunity)) {
      throw new ClientApiError({ code: 'dm_closed', message: 'This user is not accepting messages' }, 403);
    }
    const existing = conversationsState.find((c) => c.participant.id === user.id);
    if (existing) {
      hiddenConversations.delete(existing.id);
      return { conversationId: existing.id };
    }
    const u = user;
    const conv: Conversation = {
      id: `dm_${Date.now()}`,
      participant: { id: u.id, username: u.username },
      otherUserId: u.id,
      unreadCount: 0,
      blocked: false,
      presence: effectiveMockPresence(u.id),
    };
    conversationsState = [conv, ...conversationsState];
    return { conversationId: conv.id };
  },
  // PROPOSED: not in backend doc
  async getConversation(id) {
    await delay(80);
    const c = conversationsState.find((x) => x.id === id);
    if (!c || hiddenConversations.has(id)) throw new ClientApiError({ code: 'NOT_FOUND', message: 'Conversation not found' });
    return summarizeConversation(c);
  },
  // PROPOSED: not in backend doc
  async listMessages(conversationId, opts) {
    await delay(100);
    const query = dmMessageQuerySchema.parse(opts ?? {});
    const all = dms
      .filter((message) => message.conversationId === conversationId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
    const limit = Math.min(query.limit ?? (query.before ? DM_OLDER_PAGE : DM_FIRST_PAGE), DM_MAX_PAGE);
    let start = 0;
    let end = all.length;
    let hasMore = false;
    if (query.before) {
      const cursorIndex = all.findIndex((message) => message.id === query.before);
      if (cursorIndex < 0) throw new ClientApiError({ code: 'INVALID_CURSOR', message: 'Invalid message cursor' });
      start = Math.max(0, cursorIndex - limit);
      end = cursorIndex;
      hasMore = start > 0;
    } else if (query.after) {
      const cursorIndex = all.findIndex((message) => message.id === query.after);
      if (cursorIndex < 0) throw new ClientApiError({ code: 'INVALID_CURSOR', message: 'Invalid message cursor' });
      start = cursorIndex + 1;
      end = Math.min(all.length, start + limit);
      hasMore = end < all.length;
    } else {
      start = Math.max(0, all.length - limit);
      hasMore = start > 0;
    }
    const out = all.slice(start, end).map((message) => {
      const author = users.find((user) => user.id === message.senderId);
      return {
        ...message,
        authorUsername: author?.username ?? currentUser.username,
        rank: author?.rank ?? 'nobis',
        authorAvatar: author?.avatar,
      };
    });
    return {
      items: out,
      nextCursor: hasMore ? (query.after ? out[out.length - 1]?.id : out[0]?.id) ?? null : null,
      hasMore,
    };
  },
  // PROPOSED: not in backend doc
  async sendMessage(conversationId, text, opts) {
    await delay(120);
    const conv = conversationsState.find((c) => c.id === conversationId);
    if (conv?.blocked) throw new ClientApiError({ code: 'BLOCKED', message: 'Blocked' });
    const existing = opts?.clientMsgId
      ? dms.find(message => message.conversationId === conversationId &&
          message.clientMsgId === opts.clientMsgId && message.senderId === currentUser.id)
      : undefined;
    if (existing) return existing;
    const m: DirectMessage = {
      id: `m_${Date.now()}`,
      conversationId,
      senderId: currentUser.id,
      authorUsername: currentUser.username,
      rank: currentUser.rank ?? 'nobis',
      authorAvatar: currentUser.avatar,
      sender: {
        id: currentUser.id,
        username: currentUser.username,
        rank: currentUser.rank ?? 'nobis',
        avatar: currentUser.avatar,
      },
      clientMsgId: opts?.clientMsgId,
      text,
      createdAt: new Date().toISOString(),
      status: 'sent',
      replyToId: opts?.replyToId,
      replyPreview: opts?.replyPreview,
    };
    const taggedIds = resolveMentionIds('dm', conversationId, text);
    if (taggedIds.length) {
      m.mentionedUserIds = taggedIds;
      recordMentions('dm', conversationId, m.id, m.createdAt, taggedIds);
    }
    dms.push(m);
    conversationsState = conversationsState.map((c) =>
      c.id === conversationId
        ? { ...c, lastMessage: text, lastMessagePreview: text, lastMessageAt: m.createdAt }
        : c
    );
    return m;
  },
  // PROPOSED: not in backend doc
  async deleteMessage(conversationId, messageId) {
    await delay(80);
    dms = dms.map((m) =>
      m.id === messageId && m.conversationId === conversationId
        ? { ...m, deleted: true, text: '', reactions: [] }
        : m
    );
    return { ok: true };
  },
  // PROPOSED: not in backend doc
  async setMyReaction(scope, roomId, messageId, emoji, clientId) {
    return applyMyReaction(scope, roomId, messageId, emoji, clientId);
  },
  async removeMyReaction(scope, roomId, messageId, clientId) {
    return applyMyReaction(scope, roomId, messageId, null, clientId);
  },
  // PROPOSED: not in backend doc
  async listReactionUsers(scope, roomId, messageId, emoji, cursor) {
    const request = reactionPathSchema.parse({ scope, roomId, messageId, emoji });
    const query = reactionUsersQuerySchema.parse({ cursor });
    await delay(50);
    const message = getReactionMessage(request.scope, request.roomId, request.messageId);
    if (!message || message.deleted)
      throw new ClientApiError({ code: 'NOT_FOUND', message: 'Message not found' });
    const summary = message.reactions?.find((reaction) => reaction.emoji === request.emoji);
    if (!summary) return reactionUsersPageSchema.parse(paginate([]));
    const candidates: ReactionUser[] = [];
    if (summary.me)
      candidates.push({
        id: currentUser.id,
        username: currentUser.username,
        rank: currentUser.rank ?? 'nobis',
        avatar: currentUser.avatar,
        me: true,
      });
    const otherCount = Math.max(0, summary.count - Number(summary.me));
    const visibleUsers = users.filter(
      (user) => user.id !== currentUser.id && !blocked.some((block) => block.id === user.id)
    );
    for (let index = 0; index < otherCount; index += 1) {
      const user = visibleUsers[index];
      candidates.push(
        user
          ? {
              id: user.id,
              username: user.username,
              rank: user.rank ?? 'nobis',
              avatar: user.avatar,
              me: false,
            }
          : { id: `mock-user-${index}`, username: `member-${index + 1}`, rank: 'nobis', me: false }
      );
    }
    const offset = Math.max(0, Number(query.cursor || 0) || 0);
    const page = candidates.slice(offset, offset + 20);
    return reactionUsersPageSchema.parse(
      paginate(page, offset + page.length < candidates.length ? String(offset + page.length) : null)
    );
  },
  // PROPOSED: not in backend doc
  subscribeReactionEvents(scope, roomId, listener) {
    const key = reactionRoomKey(scope, roomId);
    let subscription = reactionListeners.get(key);
    if (!subscription) {
      const created = {
        listeners: new Set<(event: ReactionUpdatedEvent) => void>(),
        tick: 0,
        timer: undefined as ReturnType<typeof setInterval> | undefined,
      };
      subscription = created;
      reactionListeners.set(key, subscription);
    }
    subscription.listeners.add(listener);
    return () => {
      const active = reactionListeners.get(key);
      if (!active) return;
      active.listeners.delete(listener);
      if (active.listeners.size === 0) {
        clearInterval(active.timer);
        reactionListeners.delete(key);
      }
    };
  },
  // PROPOSED: not in backend doc
  async markRead(conversationId) {
    await delay(60);
    conversationsState = conversationsState.map((c) =>
      c.id === conversationId ? { ...c, unreadCount: 0 } : c
    );
    dms = dms.map((m) =>
      m.conversationId === conversationId && m.senderId !== currentUser.id
        ? { ...m, status: 'seen' }
        : m
    );
    return { ok: true };
  },
  // PROPOSED: not in backend doc
  async unreadCount() {
    await delay(50);
    const userId = requireMockSession();
    if (userId !== currentUser.id)
      throw new ClientApiError({ code: 'unauthenticated', message: 'Sign in to continue' });
    const assetSummaries = assets
      .filter((asset) => roleIn(asset.communityId) && canRead(asset, roleIn(asset.communityId)))
      .map(summarizeAsset);
    const dmSummaries = conversationsState.map(summarizeConversation);
    return unreadCountsSchema.parse({
      unread:
        assetSummaries.reduce((total, asset) => total + (asset.unreadCount || 0), 0) +
        dmSummaries.reduce((total, conversation) => total + conversation.unreadCount, 0),
      mentions:
        assetSummaries.reduce((total, asset) => total + (asset.mentions || 0), 0) +
        dmSummaries.reduce((total, conversation) => total + (conversation.mentions || 0), 0),
    });
  },
  async unreadSummary() {
    await delay(50);
    const userId = requireMockSession();
    if (userId !== currentUser.id)
      throw new ClientApiError({ code: 'unauthenticated', message: 'Sign in to continue' });
    const assetSummaries = assets
      .filter((asset) => roleIn(asset.communityId) && canRead(asset, roleIn(asset.communityId)))
      .map(summarizeAsset);
    const dmUnread = conversationsState.reduce((total, conversation) => total + conversation.unreadCount, 0);
    const dmMentions = conversationsState.reduce((total, conversation) => total + (conversation.mentions || 0), 0);
    return unreadSummarySchema.parse({
      dm: { unread: dmUnread, mentions: dmMentions },
      assets: assetSummaries.map((asset) => ({ assetId: asset.id, communityId: asset.communityId, unread: asset.unreadCount || 0, mentions: asset.mentions || 0 })),
    });
  },

  // PROPOSED: not in backend doc
  async blockUser(username) {
    await delay(100);
    if (!blocked.some((b) => b.username === username)) blocked.push({ id: username, username });
    conversationsState = conversationsState.map((c) =>
      c.participant.username === username ? { ...c, blocked: true } : c
    );
    return { ok: true };
  },
  // PROPOSED: not in backend doc
  async unblockUser(username) {
    await delay(100);
    blocked = blocked.filter((b) => b.username !== username);
    conversationsState = conversationsState.map((c) =>
      c.participant.username === username ? { ...c, blocked: false } : c
    );
    return { ok: true };
  },
  // PROPOSED: not in backend doc
  async listBlocked() {
    await delay(80);
    return blocked.map((user) => ({
      ...user,
      rank: users.find((entry) => entry.id === user.id)?.rank ?? 'nobis',
    }));
  },
  // PROPOSED: not in backend doc
  async reportUser() {
    await delay(120);
    return { ok: true };
  },

  // PROPOSED: not in backend doc
  async search(q, options) {
    await delay(120);
    const term = q.trim().toLowerCase();
    if (term.length < 2) return { items: [], nextCursor: null, hasMore: false } satisfies SearchPage;
    const source: SearchPage['items'] = options.type === 'people'
      ? users
        .filter((u) => u.id !== currentUser.id && u.username.toLowerCase().startsWith(term) && !blocked.some((entry) => entry.id === u.id))
        .sort((a, b) => a.username.localeCompare(b.username))
        .map((u) => ({
        kind: 'person',
        id: u.id,
        username: u.username,
        rank: u.rank ?? 'nobis',
        presence: effectiveMockPresence(u.id),
      }))
      : communitiesState
        .filter((c) => c.isPublic !== false && (c.name.toLowerCase().startsWith(term) || c.slug.toLowerCase().startsWith(term)))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((c) => ({
        kind: 'community',
        id: c.id,
        name: c.name,
        slug: c.slug,
        blurb: c.blurb,
        memberCount: c.memberCount,
      }));
    const cursorIndex = options.cursor ? source.findIndex((entry) => entry.id === options.cursor) + 1 : 0;
    const limit = Math.min(options.limit ?? 3, 20);
    const items = source.slice(cursorIndex, cursorIndex + limit);
    const hasMore = cursorIndex + items.length < source.length;
    return {
      items,
      hasMore,
      nextCursor: hasMore ? items.at(-1)?.id ?? null : null,
    } satisfies SearchPage;
  },
  async upcomingEvents() {
    await delay(80);
    return {
      items: upcomingEvents().slice(0, 3).map((event) => ({
        id: event.id,
        title: event.title,
        communityName: event.communityName,
        communitySlug: event.communitySlug,
        date: event.date,
        ...(event.time ? { time: event.time } : {}),
        ...(event.place ? { place: event.place } : {}),
      })),
    } satisfies UpcomingEventsPage;
  },
  async newFromSchool(options = {}) {
    await delay(80);
    const candidates = users
      .filter((user) => user.id !== currentUser.id && !blocked.some((entry) => entry.id === user.id))
      .sort((a, b) => a.username.localeCompare(b.username));
    const start = options.cursor ? candidates.findIndex((entry) => entry.id === options.cursor) + 1 : 0;
    const limit = Math.min(options.limit ?? 8, 20);
    const items = candidates.slice(start, start + limit).map((user) => ({
      id: user.id,
      username: user.username,
      rank: user.rank ?? 'nobis',
      ...(user.schoolName ? { schoolName: user.schoolName } : {}),
      ...(user.avatar ? { avatar: user.avatar } : {}),
    }));
    const hasMore = start + items.length < candidates.length;
    return { items, hasMore, nextCursor: hasMore ? items.at(-1)?.id ?? null : null } satisfies NewSchoolPage;
  },
  // PROPOSED: not in backend doc
  async searchSuggested() {
    await delay(100);
    const people: SearchResult[] = users
      .filter((u) => u.id !== currentUser.id && !blocked.some((entry) => entry.id === u.id))
      .slice(0, 3)
      .map((u) => ({
        kind: 'person',
        id: u.id,
        username: u.username,
        rank: u.rank ?? 'nobis',
        schoolName: u.schoolName,
        presence: effectiveMockPresence(u.id),
      }));
    const comms: SearchResult[] = communitiesState
      .filter((c) => c.isPublic !== false)
      .slice(0, 3)
      .map((c) => ({
        kind: 'community',
        id: c.id,
        name: c.name,
        slug: c.slug,
        memberCount: c.memberCount,
        category: c.category,
      }));
    return { people, communities: comms } as SearchSuggested;
  },
  // PROPOSED: not in backend doc
  async getPresence(ids) {
    await delay(60);
    return Object.fromEntries(ids.flatMap((id) => {
      const user = users.find((entry) => entry.id === id || entry.username === id);
      if (!user) return [];
      const presence = effectiveMockPresence(user.id);
      return presence ? [[user.id, presence]] : [];
    }));
  },
  async heartbeatPresence(active, _clientId) {
    await delay(30);
    const settings = mockSettings.get(currentUser.id) ?? defaultMockSettings();
    currentUser = {
      ...currentUser,
      presence: active && settings.showOnline ? 'online' : 'offline',
    };
    return { ok: true as const };
  },
  // PROPOSED: not in backend doc
  async setPresence(mode) {
    await delay(80);
    const current = mockSettings.get(currentUser.id) ?? defaultMockSettings();
    const next = userSettingsSchema.parse({ ...current, showOnline: mode === 'online' });
    mockSettings.set(currentUser.id, next);
    currentUser = { ...currentUser, presence: mode === 'offline' ? 'offline' : 'online' };
    return { presence: currentUser.presence ?? 'online' };
  },
  // PROPOSED: not in backend doc
  async recentDms(limit = 6) {
    await delay(80);
    return [...conversationsState]
      .filter((c) => !c.blocked)
      .sort((a, b) => (b.lastMessageAt || '').localeCompare(a.lastMessageAt || ''))
      .slice(0, limit)
      .map(summarizeConversation);
  },
  // PROPOSED: not in backend doc
  async setConversationMuted(conversationId, muted) {
    await delay(80);
    conversationsState = conversationsState.map((c) =>
      c.id === conversationId ? { ...c, muted } : c
    );
    const c = conversationsState.find((x) => x.id === conversationId);
    if (!c) throw new ClientApiError({ code: 'NOT_FOUND', message: 'Conversation not found' });
    return c;
  },
  // PROPOSED: not in backend doc
  async hideConversation(conversationId) {
    await delay(80);
    if (!conversationsState.some((conversation) => conversation.id === conversationId)) {
      throw new ClientApiError({ code: 'NOT_FOUND', message: 'Conversation not found' });
    }
    hiddenConversations.add(conversationId);
    return { ok: true };
  },

  // PROPOSED: not in backend doc
  async discover() {
    await delay(200);
    const sections: DiscoverResponse['sections'] = [
      { id: 'topCommunities', items: topCommunities() },
      { id: 'peopleYouMayKnow', items: suggestedPeople() },
      { id: 'birthdays', items: todayBirthdays() },
      { id: 'events', items: upcomingEvents() },
      { id: 'newStudents', items: newStudents() },
      { id: 'interestCommunities', items: interestCommunities() },
    ];
    return { sections };
  },
  // PROPOSED: not in backend doc
  async dismissPerson() {
    await delay(60);
    return { ok: true };
  },

  async listClusterRules(slug) {
    await delay(80);
    const community = communityById(slug);
    if (!community) throw new ClientApiError({ code: 'NOT_FOUND', message: 'Cluster not found' });
    const role = roleIn(community.id);
    const canManage = role === 'owner' || role === 'admin';
    if (!mockRules[community.id]) {
      const now = new Date().toISOString();
      mockRules[community.id] = [
        { id: `${community.id}_rule_1`, communityId: community.id, title: 'Be kind and constructive', description: 'Critique work, never people. Keep feedback specific.', category: 'conduct', position: 0, status: 'active', version: 1, severity: 'medium', enforcementType: 'manual', enforcementConfig: {}, actionMode: 'flag', ladderSteps: null, ladderWindowDays: null, severityJumpStep: null, createdAt: now, updatedAt: now },
        { id: `${community.id}_rule_2`, communityId: community.id, title: 'Keep posts on topic', description: 'Use the right asset for each post. Move side chats to #general.', category: 'content', position: 1, status: 'active', version: 1, severity: 'low', enforcementType: 'manual', enforcementConfig: {}, actionMode: 'flag', ladderSteps: null, ladderWindowDays: null, severityJumpStep: null, createdAt: now, updatedAt: now },
        { id: `${community.id}_rule_3`, communityId: community.id, title: 'No spam or self-promotion', description: 'Ask an admin before you share a product, event or referral link.', category: 'promotion', position: 2, status: 'active', version: 1, severity: 'medium', enforcementType: 'repeat', enforcementConfig: { max: 3, windowMinutes: 10 }, actionMode: 'flag', ladderSteps: null, ladderWindowDays: null, severityJumpStep: null, createdAt: now, updatedAt: now },
      ];
      mockRulesVersion[community.id] = Math.max(mockRulesVersion[community.id] ?? 0, 1);
    }
    const version = mockRulesVersion[community.id] ?? 0;
    const agreed = mockRuleAgreements.get(`${community.id}:${currentUser.id}`) ?? 0;
    return {
      items: (mockRules[community.id] ?? []).filter(rule => canManage || rule.status === 'active'),
      canManage,
      role,
      agreementRequired: Boolean(mockRulesRequired[community.id]),
      rulesVersion: version,
      acknowledged: version === 0 || agreed >= version,
    };
  },
  async createClusterRule(slug, data) {
    await delay(80);
    const community = requireMockAdmin(slug);
    const rules = (mockRules[community.id] ??= []);
    if (rules.filter(rule => rule.status === 'active').length >= 20) {
      throw new ClientApiError({ code: 'rule_limit_reached', message: 'A cluster can have at most 20 active rules' });
    }
    const now = new Date().toISOString();
    const rule = {
      id: `rule_${Date.now()}`,
      communityId: community.id,
      title: data.title,
      description: data.description,
      category: data.category,
      position: rules.filter(item => item.status === 'active').length,
      status: 'active' as const,
      version: 1,
      severity: data.severity ?? 'low' as const,
      enforcementType: data.enforcementType ?? 'manual' as const,
      enforcementConfig: data.enforcementConfig ?? {},
      actionMode: data.actionMode ?? 'flag' as const,
      ladderSteps: data.ladderSteps ?? null,
      ladderWindowDays: data.ladderWindowDays ?? null,
      severityJumpStep: data.severityJumpStep ?? null,
      createdAt: now,
      updatedAt: now,
    };
    rules.push(rule);
    return rule;
  },
  async updateClusterRule(slug, ruleId, data) {
    await delay(80);
    const community = requireMockAdmin(slug);
    const rule = (mockRules[community.id] ?? []).find(item => item.id === ruleId);
    if (!rule) throw new ClientApiError({ code: 'not_found', message: 'Rule not found' });
    Object.assign(rule, {
      title: data.title,
      description: data.description,
      category: data.category,
      severity: data.severity ?? rule.severity,
      enforcementType: data.enforcementType ?? rule.enforcementType,
      enforcementConfig: data.enforcementConfig ?? rule.enforcementConfig,
      actionMode: data.actionMode ?? rule.actionMode,
      ladderSteps: data.ladderSteps ?? rule.ladderSteps,
      ladderWindowDays: data.ladderWindowDays ?? rule.ladderWindowDays,
      severityJumpStep: data.severityJumpStep ?? rule.severityJumpStep,
      version: rule.version + 1,
      updatedAt: new Date().toISOString(),
    });
    if (data.notifyMembers) {
      mockRulesVersion[community.id] = (mockRulesVersion[community.id] ?? 0) + 1;
    }
    return { ...rule };
  },
  async archiveClusterRule(slug, ruleId) {
    await delay(60);
    const community = requireMockAdmin(slug);
    const rule = (mockRules[community.id] ?? []).find(item => item.id === ruleId);
    if (!rule) throw new ClientApiError({ code: 'not_found', message: 'Rule not found' });
    rule.status = 'archived';
    rule.version += 1;
    return { ...rule };
  },
  async restoreClusterRule(slug, ruleId) {
    await delay(60);
    const community = requireMockAdmin(slug);
    const rule = (mockRules[community.id] ?? []).find(item => item.id === ruleId);
    if (!rule) throw new ClientApiError({ code: 'not_found', message: 'Rule not found' });
    rule.status = 'active';
    rule.version += 1;
    return { ...rule };
  },
  async reorderClusterRules(slug, ids) {
    await delay(60);
    const community = requireMockAdmin(slug);
    const rules = mockRules[community.id] ?? [];
    ids.forEach((id, index) => {
      const rule = rules.find(item => item.id === id);
      if (rule) rule.position = index;
    });
    return { ok: true };
  },
  async agreeClusterRules(slug, version) {
    await delay(60);
    const community = communityById(slug);
    if (!community || !roleIn(community.id)) throw new ClientApiError({ code: 'community_forbidden', message: 'You must be a member of this cluster' });
    mockRuleAgreements.set(`${community.id}:${currentUser.id}`, version);
    return { ok: true, rulesVersion: version };
  },
  async updateClusterRulesSettings(slug, rulesRequired) {
    await delay(60);
    const community = requireMockAdmin(slug);
    mockRulesRequired[community.id] = rulesRequired;
    return { ok: true };
  },
  async reportClusterTarget(slug, data) {
    await delay(100);
    const community = communityById(slug);
    if (!community) throw new ClientApiError({ code: 'NOT_FOUND', message: 'Cluster not found' });
    if (!roleIn(community.id)) throw new ClientApiError({ code: 'community_forbidden', message: 'You must be a member of this cluster' });
    const existing = mockReports.find(report =>
      report.communityId === community.id && report.reporterId === currentUser.id &&
      report.targetKind === data.targetKind && report.targetId === data.targetId,
    );
    if (existing) return { id: existing.id, duplicate: true };
    if (data.targetKind === 'user' && data.targetId === currentUser.id) {
      throw new ClientApiError({ code: 'validation_failed', message: 'You cannot report yourself' });
    }
    if (data.targetKind === 'message') {
      const message = posts.find(item => item.id === data.targetId);
      if (!message) throw new ClientApiError({ code: 'not_found', message: 'Message not found in this cluster' });
      if (message.authorId === currentUser.id) throw new ClientApiError({ code: 'validation_failed', message: 'You cannot report yourself' });
    }
    const rule = (mockRules[community.id] ?? []).find(item => item.id === data.ruleId);
    const report = {
      id: `report_${Date.now()}`,
      communityId: community.id,
      reporterId: currentUser.id,
      targetKind: data.targetKind,
      targetId: data.targetId,
      reportedUserId: data.targetKind === 'user'
        ? data.targetId
        : posts.find(item => item.id === data.targetId)?.authorId ?? null,
      reason: data.reason,
      note: data.note ?? '',
      ruleId: rule?.id ?? null,
      ruleVersion: rule?.version ?? null,
      status: 'open' as const,
      createdAt: new Date().toISOString(),
    };
    mockReports.push(report);
    return { id: report.id, duplicate: false };
  },
  async reportToSquare(slug, data) {
    await delay(80);
    const community = communityById(slug);
    if (!community) throw new ClientApiError({ code: 'NOT_FOUND', message: 'Cluster not found' });
    return { id: `platform_${Date.now()}`, ok: true };
  },
  async listClusterReports(slug, status) {
    await delay(80);
    const community = requireMockAdmin(slug);
    const rows = mockReports.filter(report => report.communityId === community.id && report.status === status);
    const grouped = new Map<string, typeof rows>();
    rows.forEach(report => {
      const key = `${report.targetKind}:${report.targetId}`;
      grouped.set(key, [...(grouped.get(key) ?? []), report]);
    });
    return {
      items: [...grouped.values()].map(group => {
        const first = group[0];
        const user = first.reportedUserId ? users.find(item => item.id === first.reportedUserId) : undefined;
        return {
          id: first.id,
          targetKind: first.targetKind,
          targetId: first.targetId,
          reportedUserId: first.reportedUserId,
          reportedUsername: user?.username ?? null,
          reasons: [...new Set(group.map(item => item.reason))],
          reportCount: group.length,
          ruleId: first.ruleId,
          ruleTitle: first.ruleId ? (mockRules[community.id] ?? []).find(item => item.id === first.ruleId)?.title ?? null : null,
          ruleVersion: first.ruleVersion,
          status: first.status,
          note: first.note,
          createdAt: first.createdAt,
        };
      }),
      nextCursor: null,
    };
  },
  async getClusterReport(slug, reportId) {
    await delay(80);
    const community = requireMockAdmin(slug);
    const report = mockReports.find(item => item.id === reportId && item.communityId === community.id);
    if (!report) throw new ClientApiError({ code: 'not_found', message: 'Report not found' });
    const reportUser = report.reportedUserId ? users.find(item => item.id === report.reportedUserId) : undefined;
    const message = report.targetKind === 'message' ? posts.find(item => item.id === report.targetId) : undefined;
    return {
      id: report.id,
      targetKind: report.targetKind,
      targetId: report.targetId,
      reason: report.reason,
      note: report.note,
      status: report.status,
      createdAt: report.createdAt,
      reportedUser: report.reportedUserId ? { id: report.reportedUserId, username: reportUser?.username ?? '' } : null,
      reporter: roleIn(community.id) === 'owner' ? { id: report.reporterId, username: currentUser.username } : null,
      rule: report.ruleId
        ? { id: report.ruleId, title: (mockRules[community.id] ?? []).find(item => item.id === report.ruleId)?.title ?? 'Rule', version: report.ruleVersion ?? 1 }
        : null,
      snapshot: message
        ? { messageId: message.id, text: message.content ?? '', authorUsername: message.authorUsername, createdAt: message.createdAt }
        : { text: report.note },
      context: message ? [{ id: message.id, authorUsername: message.authorUsername ?? '', text: message.content ?? '', createdAt: message.createdAt, seq: 0 }] : [],
      history: mockActions
        .filter(action => action.communityId === community.id && action.targetUserId === report.reportedUserId)
        .map(action => ({ ...action, expiresAt: action.expiresAt, actorUsername: currentUser.username })),
    };
  },
  async actOnClusterReport(slug, reportId, data) {
    await delay(120);
    const community = requireMockAdmin(slug);
    const report = mockReports.find(item => item.id === reportId && item.communityId === community.id);
    if (!report) throw new ClientApiError({ code: 'not_found', message: 'Report not found' });
    if (report.status !== 'open') return { ok: true, action: null, duplicate: true };
    const actorRole = roleIn(community.id);
    const targetRole = report.reportedUserId ? roleInFor(community.id, report.reportedUserId) : null;
    if (targetRole === 'owner') throw new ClientApiError({ code: 'community_forbidden', message: 'Nobody can act on the owner' });
    if (actorRole === 'admin' && targetRole !== 'member') {
      throw new ClientApiError({ code: 'community_forbidden', message: 'Only the owner can act on an admin' });
    }
    if (data.action === 'ban' || data.action === 'remove') {
      memberships[community.id] = (memberships[community.id] ?? []).filter(member => member.userId !== report.reportedUserId);
      community.memberCount = Math.max(0, community.memberCount - 1);
    }
    if (data.action === 'restrict') {
      mockRestrictions.push({
        userId: report.reportedUserId ?? '',
        username: users.find(item => item.id === report.reportedUserId)?.username ?? '',
        restriction: 'timeout',
        expiresAt: new Date(Date.now() + (data.durationHours ?? 24) * 60 * 60_000).toISOString(),
        reason: data.reason ?? '',
        actionId: `action_${Date.now()}`,
        userIdKey: `${community.id}:${report.reportedUserId ?? ''}`,
        createdAt: new Date().toISOString(),
        createdByUsername: currentUser.username,
      });
    }
    if (data.action === 'ban') {
      mockRestrictions.push({
        userId: report.reportedUserId ?? '',
        username: users.find(item => item.id === report.reportedUserId)?.username ?? '',
        restriction: 'banned',
        expiresAt: null,
        reason: data.reason ?? '',
        actionId: `action_${Date.now()}`,
        userIdKey: `${community.id}:${report.reportedUserId ?? ''}`,
        createdAt: new Date().toISOString(),
        createdByUsername: currentUser.username,
      });
    }
    mockReports.filter(item => item.communityId === community.id && item.targetKind === report.targetKind && item.targetId === report.targetId)
      .forEach(item => { item.status = data.action === 'dismiss' ? 'dismissed' : 'resolved'; });
    mockActions.push({
      id: `action_${Date.now()}`,
      action: data.action,
      reason: data.reason ?? '',
      communityId: community.id,
      targetUserId: report.reportedUserId,
      createdAt: new Date().toISOString(),
      expiresAt: data.action === 'restrict' ? new Date(Date.now() + (data.durationHours ?? 24) * 60 * 60_000).toISOString() : null,
    });
    return { ok: true, action: data.action, duplicate: false };
  },
  async listClusterRestrictions(slug) {
    await delay(60);
    const community = requireMockAdmin(slug);
    return { items: mockRestrictions.filter(item => item.userIdKey.startsWith(`${community.id}:`)) };
  },
  async revokeClusterRestriction(slug, userId, kind) {
    await delay(60);
    const community = requireMockAdmin(slug);
    mockRestrictions = mockRestrictions.filter(item => !(item.userIdKey === `${community.id}:${userId}` && item.restriction === kind));
    return { ok: true };
  },
  async getMyClusterRestriction(slug) {
    await delay(40);
    const community = communityById(slug);
    if (!community) throw new ClientApiError({ code: 'NOT_FOUND', message: 'Cluster not found' });
    const restriction = mockRestrictions.find(item => item.userIdKey === `${community.id}:${currentUser.id}` &&
      (!item.expiresAt || Date.parse(item.expiresAt) > Date.now()));
    return {
      restriction: restriction
        ? { restriction: restriction.restriction, expiresAt: restriction.expiresAt, reason: restriction.reason, actionId: restriction.actionId }
        : null,
    };
  },
  async listClusterAudit(slug) {
    await delay(60);
    const community = requireMockAdmin(slug);
    return {
      items: mockActions.filter(item => item.communityId === community.id).map(item => ({
        id: item.id,
        action: item.action,
        targetKind: 'user',
        targetId: item.targetUserId,
        actorUsername: currentUser.username,
        metadata: { reason: item.reason },
        createdAt: item.createdAt,
      })),
      nextCursor: null,
    };
  },
  async listNotices() {
    await delay(40);
    return { items: mockNotices.slice().reverse() };
  },
  async readNotice(id) {
    await delay(30);
    const notice = mockNotices.find(item => item.id === id);
    if (notice) notice.readAt = new Date().toISOString();
    return { ok: true };
  },
  async getClusterModerationOverview(slug) {
    await delay(60);
    const community = requireMockAdmin(slug);
    const latest = mockActions.filter(item => item.communityId === community.id).slice().reverse();
    const overview: ClusterModerationOverview = {
      openReports: mockReports.filter(item => item.communityId === community.id && item.status === 'open').length,
      pendingReviews: mockReports.filter(item => item.communityId === community.id && item.status === 'open' && item.ruleId).length,
      confirmedViolations: mockActions.filter(item => item.communityId === community.id).length,
      activeRestrictions: mockRestrictions.filter(item => item.userIdKey.startsWith(`${community.id}:`)).length,
      openAppeals: mockAppeals.filter(item => item.communityId === community.id && (item.status === 'submitted' || item.status === 'under_review')).length,
      recentActions: latest.length,
      latestActions: latest.slice(0, 5).map(item => ({
        id: item.id,
        action: item.action,
        reason: item.reason,
        targetUsername: item.targetUserId ? users.find(user => user.id === item.targetUserId)?.username ?? null : null,
        actorUsername: currentUser.username,
        createdAt: item.createdAt,
      })),
    };
    return overview;
  },
  async listClusterViolations(slug, filters = {}) {
    await delay(60);
    const community = requireMockAdmin(slug);
    const rules = mockRules[community.id] ?? [];
    return {
      items: mockReports
        .filter(report => report.communityId === community.id && report.status === 'open')
        .filter(report => !filters.status || filters.status === 'suspected')
        .filter(report => !filters.detection || filters.detection === 'manual')
        .map(report => {
          const rule = rules.find(item => item.id === report.ruleId);
          return {
            id: `violation_${report.id}`,
            status: 'suspected' as const,
            detectionMethod: 'manual' as const,
            createdAt: report.createdAt,
            activityKind: report.targetKind === 'message' ? 'message' as const : 'member' as const,
            activityRef: report.targetId,
            ruleVersion: report.ruleVersion,
            member: { id: report.reportedUserId ?? '', username: users.find(user => user.id === report.reportedUserId)?.username ?? '' },
            rule: rule ? { title: rule.title, category: rule.category, severity: rule.severity } : null,
            appealId: null,
            appealStatus: null,
          };
        })
        .filter(item => !filters.severity || item.rule?.severity === filters.severity),
      nextCursor: null,
    };
  },
  async listClusterAppeals(slug, status) {
    await delay(60);
    const community = requireMockAdmin(slug);
    const open = (value: string) => value === 'submitted' || value === 'under_review';
    return {
      items: mockAppeals
        .filter(item => item.communityId === community.id)
        .filter(item => status === 'all' || (status === 'open' ? open(item.status) : !open(item.status)))
        .map(item => {
          const action = mockActions.find(entry => entry.id === item.actionId);
          return {
            id: item.id,
            status: item.status,
            reason: item.reason,
            createdAt: item.createdAt,
            decidedAt: item.decidedAt,
            member: { id: item.userId, username: users.find(user => user.id === item.userId)?.username ?? '' },
            action: {
              id: item.actionId,
              action: action?.action ?? 'warn',
              reason: action?.reason ?? '',
              actorId: currentUser.id,
              actorUsername: currentUser.username,
            },
            reviewer: item.reviewerId ? { id: item.reviewerId, username: currentUser.username } : null,
            canReview: open(item.status),
          };
        }),
      nextCursor: null,
    };
  },
  async getClusterAppeal(slug, appealId): Promise<ClusterAppealCase> {
    await delay(60);
    const community = requireMockAdmin(slug);
    const appeal = mockAppeals.find(item => item.id === appealId && item.communityId === community.id);
    if (!appeal) throw new ClientApiError({ code: 'not_found', message: 'Appeal not found' });
    const action = mockActions.find(entry => entry.id === appeal.actionId);
    const rule = (mockRules[community.id] ?? []).find(item => item.title === action?.reason);
    return {
      id: appeal.id,
      status: appeal.status,
      reason: appeal.reason,
      supportingText: appeal.supportingText,
      decisionExplanation: appeal.decisionExplanation || null,
      createdAt: appeal.createdAt,
      decidedAt: appeal.decidedAt,
      member: { id: appeal.userId, username: users.find(user => user.id === appeal.userId)?.username ?? '' },
      action: {
        id: appeal.actionId,
        action: action?.action ?? 'warn',
        reason: action?.reason ?? '',
        actorId: currentUser.id,
        actorUsername: currentUser.username,
        createdAt: action?.createdAt ?? appeal.createdAt,
        expiresAt: action?.expiresAt ?? null,
      },
      rule: rule ? { id: rule.id, title: rule.title, version: rule.version, severity: rule.severity } : null,
      evidence: {},
      history: action
        ? [{ id: action.id, action: action.action, reason: action.reason, createdAt: action.createdAt, expiresAt: action.expiresAt, actorUsername: currentUser.username }]
        : [],
      violations: [],
      reviewer: appeal.reviewerId ? { id: appeal.reviewerId, username: currentUser.username } : null,
      canReview: appeal.status === 'submitted' || appeal.status === 'under_review',
      reviewBlockedReason: null,
    };
  },
  async claimClusterAppeal(slug, appealId) {
    await delay(60);
    const community = requireMockAdmin(slug);
    const appeal = mockAppeals.find(item => item.id === appealId && item.communityId === community.id);
    if (!appeal) throw new ClientApiError({ code: 'not_found', message: 'Appeal not found' });
    if (appeal.status !== 'submitted' && appeal.status !== 'under_review') {
      throw new ClientApiError({ code: 'appeal_decided', message: 'This appeal is already decided' });
    }
    appeal.reviewerId = currentUser.id;
    appeal.status = 'under_review';
    return { ok: true, status: appeal.status };
  },
  async decideClusterAppeal(slug, appealId, data) {
    await delay(80);
    const community = requireMockAdmin(slug);
    const appeal = mockAppeals.find(item => item.id === appealId && item.communityId === community.id);
    if (!appeal) throw new ClientApiError({ code: 'not_found', message: 'Appeal not found' });
    if (appeal.status === 'accepted' || appeal.status === 'rejected' || appeal.status === 'withdrawn') {
      return { duplicate: true, status: appeal.status, explanation: appeal.decisionExplanation };
    }
    const accepted = data.decision === 'accept';
    appeal.status = accepted ? 'accepted' : 'rejected';
    appeal.decisionExplanation = data.explanation;
    appeal.decidedAt = new Date().toISOString();
    appeal.reviewerId = currentUser.id;
    if (accepted) {
      mockRestrictions = mockRestrictions.filter(item => !(item.userIdKey === `${community.id}:${appeal.userId}` && item.actionId === appeal.actionId));
    }
    return { duplicate: false, status: appeal.status, explanation: appeal.decisionExplanation };
  },
  async getClusterLadder(slug) {
    await delay(50);
    const community = requireMockAdmin(slug);
    mockLadders[community.id] ??= {
      windowDays: 30,
      steps: [
        { count: 1, action: 'warning', message: 'This is a reminder of the cluster rules.' },
        { count: 2, action: 'restrict', durationHours: 24, message: 'Posting is paused for 24 hours.' },
        { count: 3, action: 'restrict', durationHours: 168, message: 'Posting is paused for 7 days.' },
        { count: 4, action: 'flag', message: 'A moderator will review your next step.' },
      ],
    };
    return mockLadders[community.id];
  },
  async updateClusterLadder(slug, data) {
    await delay(60);
    const community = requireMockAdmin(slug);
    mockLadders[community.id] = { windowDays: data.windowDays, steps: data.steps };
    return mockLadders[community.id];
  },
  async getMyClusterAppeal(actionId): Promise<ClusterMemberAppeal> {
    await delay(50);
    const action = mockActions.find(item => item.id === actionId && item.targetUserId === currentUser.id);
    if (!action) throw new ClientApiError({ code: 'not_found', message: 'Sanction not found' });
    const community = communityById(action.communityId);
    const appeal = mockAppeals.find(item => item.actionId === actionId);
    return {
      sanction: {
        id: action.id,
        action: action.action,
        reason: action.reason,
        communityName: community?.name ?? '',
        communitySlug: community?.slug ?? null,
        ruleTitle: null,
        ruleVersion: null,
        createdAt: action.createdAt,
        expiresAt: action.expiresAt,
        revokedAt: null,
        appealableUntil: new Date(Date.parse(action.createdAt) + 14 * 86_400_000).toISOString(),
      },
      appeal: appeal
        ? {
            id: appeal.id,
            status: appeal.status,
            reason: appeal.reason,
            supportingText: appeal.supportingText,
            decisionExplanation: appeal.decisionExplanation || null,
            createdAt: appeal.createdAt,
            decidedAt: appeal.decidedAt,
          }
        : null,
    };
  },
  async submitClusterAppeal(actionId, data) {
    await delay(80);
    const action = mockActions.find(item => item.id === actionId && item.targetUserId === currentUser.id);
    if (!action) throw new ClientApiError({ code: 'not_found', message: 'Sanction not found' });
    if (mockAppeals.some(item => item.actionId === actionId)) {
      throw new ClientApiError({ code: 'appeal_exists', message: 'You already appealed this sanction' });
    }
    const appeal: MockAppeal = {
      id: `appeal_${Date.now()}`,
      communityId: action.communityId,
      actionId,
      userId: currentUser.id,
      reason: data.reason,
      supportingText: data.supportingText ?? '',
      status: 'submitted',
      reviewerId: null,
      decisionExplanation: '',
      decidedAt: null,
      createdAt: new Date().toISOString(),
    };
    mockAppeals.push(appeal);
    return { id: appeal.id, status: appeal.status };
  },
  async withdrawClusterAppeal(appealId) {
    await delay(60);
    const appeal = mockAppeals.find(item => item.id === appealId && item.userId === currentUser.id);
    if (!appeal) throw new ClientApiError({ code: 'not_found', message: 'Appeal not found' });
    if (appeal.status !== 'submitted' && appeal.status !== 'under_review') {
      throw new ClientApiError({ code: 'appeal_decided', message: 'This appeal is already decided' });
    }
    appeal.status = 'withdrawn';
    return { ok: true, status: 'withdrawn' };
  },
});

void ASSET_CATEGORY_ORDER;
