import { z } from 'zod';
import { validateUsername } from './username';

export const usernameSchema = z.string().superRefine((v, ctx) => {
  const r = validateUsername(v);
  if (!r.ok) ctx.addIssue({ code: z.ZodIssueCode.custom, message: r.reason });
});

export const emailSchema = z.string().email('Enter a valid email');
export const clientVersionSchema = z.object({
  minClientVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
  latestVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
}).strict();
export const codeSchema = z.string().regex(/^\d{6}$/, 'Enter the 6-digit code');
export const dobSchema = z.string().min(1, 'Date of birth is required');

const idSchema = z.string().min(1).max(128);
const cursorSchema = z.string().min(1).max(2048);
export const avatarReferenceSchema = z
  .object({
    id: idSchema,
    url: z.string().url().optional(),
  })
  .strict();
export const setAvatarRequestSchema = z.object({ avatarId: idSchema }).strict();
export const setAvatarResponseSchema = z.object({ avatar: avatarReferenceSchema }).strict();
export const educationStatusSchema = z.enum(['student', 'alumni']);
export const institutionTypeSchema = z.enum([
  'university',
  'polytechnic',
  'college_of_education',
  'monotechnic',
  'specialized',
  'other',
]);
export const institutionOwnershipSchema = z.enum(['federal', 'state', 'private', 'unknown']);

export const userSchema = z
  .object({
    id: idSchema,
    email: z.string().email().optional(),
    username: z.string().min(1).max(64),
    rank: z.string().min(1).default('nobis'),
    displayName: z.string().max(100).optional(),
    schoolId: idSchema.optional(),
    schoolName: z.string().max(200).optional(),
    educationStatus: educationStatusSchema.optional(),
    avatar: avatarReferenceSchema.optional(),
    bannerUrl: z.string().max(2048).optional(),
    verifiedStudent: z.boolean(),
    joinedAt: z.string().min(1),
    bio: z.string().max(500).optional(),
    skills: z.array(z.string().max(64)).optional(),
    badgeIds: z.array(idSchema).optional(),
    presence: z.enum(['online', 'offline']).optional(),
    birthdayToday: z.boolean().optional(),
    showBirthday: z.boolean().optional(),
    joinedCommunitySlugs: z.array(z.string().max(100)).optional(),
    status: z.string().max(160).optional(),
    department: z.string().max(120).optional(),
    level: z.string().max(40).optional(),
    links: z
      .array(z.object({ label: z.string().max(60), url: z.string().url() }).strict())
      .optional(),
    location: z.string().max(120).optional(),
    languages: z.array(z.string().max(60)).optional(),
  })
  .strict();
export const userUpdateSchema = userSchema
  .pick({
    displayName: true,
    bannerUrl: true,
    bio: true,
    status: true,
    department: true,
    level: true,
    location: true,
    educationStatus: true,
    skills: true,
    links: true,
  })
  .extend({
    showBirthday: z.boolean().optional(),
    appearOffline: z.boolean().optional(),
    showCommunities: z.boolean().optional(),
  })
  .partial()
  .strict();
export const authUserSchema = userSchema.extend({ profileComplete: z.boolean() }).strict();
export const communityRoleSchema = z.enum(['owner', 'admin', 'member']);
export const communityMemberSchema = z.object({
  id: idSchema,
  username: z.string().min(1).max(64),
  rank: z.string().min(1).default('nobis'),
  avatar: avatarReferenceSchema.optional(),
  schoolName: z.string().max(200).optional(),
  role: communityRoleSchema,
  presence: z.enum(['online', 'offline']).optional(),
}).strict();
export const communityMembersSchema = z.object({
  owners: z.array(communityMemberSchema).default([]),
  admins: z.array(communityMemberSchema).default([]),
  online: z.array(communityMemberSchema).default([]),
  offline: z.array(communityMemberSchema).default([]),
  page: z.object({
    next: z.string().nullable(),
    prev: z.string().nullable(),
  }).strict().optional(),
}).strict();
export const communitySchema = z.object({
  id: idSchema,
  name: z.string().min(1).max(60),
  slug: z.string().min(1).max(100),
  blurb: z.string().max(200).default(''),
  description: z.string().max(300).optional(),
  guidelines: z.string().max(5000).optional(),
  memberCount: z.number().int().nonnegative().default(0),
  category: z.string().max(60).default('Community'),
  schoolName: z.string().max(200).optional(),
  avatar: z.string().optional(),
  iconUrl: z.string().url().optional(),
  iconThumbUrl: z.string().url().optional(),
  iconVersion: z.number().int().positive().default(1),
  bannerUrl: z.string().max(2048).optional(),
  categories: z.array(z.string().max(60)).default([]),
  tags: z.array(z.string().max(64)).default([]),
  roles: z.array(communityRoleSchema).default([]),
  members: z.array(communityMemberSchema).default([]),
  onlineCount: z.number().int().nonnegative().default(0),
  joined: z.boolean().default(false),
  isPublic: z.boolean().default(true),
  allowMemberCards: z.boolean().default(true),
  allowMemberAll: z.boolean().default(true),
  notifyAll: z.boolean().default(true),
  joinPolicy: z.enum(['open', 'request', 'invite-only']).optional(),
  role: communityRoleSchema.nullable().optional(),
  unreadCount: z.number().int().nonnegative().default(0),
  mentions: z.number().int().nonnegative().default(0),
}).strict();
export const ASSET_LUCIDE_ICON_KEYS = [
  'announcements', 'megaphone', 'guidelines', 'calendar', 'general', 'message',
  'tickets', 'ticket', 'support', 'lifebuoy', 'hash', 'book', 'bulb', 'rocket',
  'sparkles', 'target', 'coffee', 'gift', 'trophy', 'lock', 'list', 'board',
  'scroll', 'star', 'flag', 'globe', 'pin', 'heart', 'users', 'folder',
  'alert', 'archive', 'activity', 'award', 'banknote', 'bell', 'blocks', 'brain',
  'briefcase', 'building', 'camera', 'car', 'check', 'clipboard', 'clock', 'cloud',
  'code', 'coins', 'compass', 'cpu', 'creditcard', 'crown', 'database', 'file',
  'flame', 'gamepad', 'gem', 'globe2', 'graduation', 'handshake', 'hotel', 'image',
  'info', 'laptop', 'link', 'luggage', 'map', 'mic', 'monitor', 'mountain',
  'music', 'newspaper', 'notebook', 'package', 'party', 'pen', 'piggybank',
  'plane', 'printer', 'puzzle', 'refresh', 'search', 'server', 'settings',
  'shield', 'ship', 'shopping', 'tag', 'terminal', 'thumbsup', 'train', 'trending',
  'user', 'usercheck', 'userplus', 'video', 'wallet', 'wifi', 'wrench', 'zap',
] as const;
export type AssetLucideIconKey = typeof ASSET_LUCIDE_ICON_KEYS[number];
const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
export const assetIconSchema = z.union([
  z.enum(ASSET_LUCIDE_ICON_KEYS),
  z.string().min(1).max(32).refine((value) => {
    const segments = [...graphemeSegmenter.segment(value)];
    if (segments.length !== 1) return false;
    const grapheme = segments[0].segment;
    return (/\p{Extended_Pictographic}/u.test(grapheme) || /^\p{Regional_Indicator}{2}$/u.test(grapheme)) && !/[<>&"']/u.test(grapheme);
  }, 'Icon must be an allowed Lucide icon key or a single emoji'),
]);
export const assetKindSchema = z.enum(['chat', 'feed', 'rules', 'events', 'list', 'board', 'campaigns']);
export const assetCategorySchema = z.enum(['Information', 'Community', 'Resources', 'Build']);
export const assetPermissionsSchema = z.object({
  canRead: z.array(communityRoleSchema).default([]),
  canPost: z.array(communityRoleSchema).default([]),
  canPin: z.array(communityRoleSchema).default([]),
}).strict();
export const editableAssetPermissionsSchema = z.object({
  canRead: z.array(communityRoleSchema).min(1).max(3),
  canPost: z.array(communityRoleSchema).min(1).max(3),
  canPin: z.array(communityRoleSchema).min(1).max(3),
}).strict().refine(permissions =>
  permissions.canRead.includes('owner') &&
  permissions.canPost.includes('owner') &&
  permissions.canPin.includes('owner') &&
  new Set(permissions.canRead).size === permissions.canRead.length &&
  new Set(permissions.canPost).size === permissions.canPost.length &&
  new Set(permissions.canPin).size === permissions.canPin.length,
  'Permission lists must be unique and keep owner access',
);
export const updateAssetPermissionsRequestSchema = z.object({
  permissions: editableAssetPermissionsSchema,
}).strict();
export const createCommunityAssetRequestSchema = z.object({
  name: z.string().trim().min(2).max(24).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  kind: assetKindSchema,
  category: assetCategorySchema,
  description: z.string().max(80).optional(),
  permissions: editableAssetPermissionsSchema.default({
    canRead: ['owner', 'admin', 'member'],
    canPost: ['owner', 'admin', 'member'],
    canPin: ['owner', 'admin'],
  }),
  icon: assetIconSchema.nullable().optional(),
}).strict();
export const addCatalogAssetRequestSchema = z.object({
  catalogKey: z.string().min(1).max(100),
}).strict();
export const addCommunityAssetRequestSchema = z.union([
  addCatalogAssetRequestSchema,
  createCommunityAssetRequestSchema,
]);
export const updateCommunityAssetRequestSchema = z.object({
  name: z.string().trim().min(2).max(24).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
  permissions: editableAssetPermissionsSchema.optional(),
  icon: assetIconSchema.nullable().optional(),
}).strict().refine(input => Object.keys(input).length > 0, 'Provide at least one asset field to update');
export const assetSchema = z.object({
  id: idSchema,
  communityId: idSchema,
  name: z.string().min(1).max(100),
  slug: z.string().min(1).max(100),
  description: z.string().max(2000).optional(),
  kind: assetKindSchema,
  category: assetCategorySchema,
  template: z.string().max(100).optional(),
  permissions: assetPermissionsSchema.default({ canRead: [], canPost: [], canPin: [] }),
  isDefault: z.boolean().default(false),
  catalogKey: z.string().max(100).optional(),
  order: z.number().int().nonnegative().default(0),
  hiddenFromMembers: z.boolean().default(false),
  icon: assetIconSchema.nullable().optional(),
  locked: z.boolean().default(false),
  unreadCount: z.number().int().nonnegative().default(0),
  mentions: z.number().int().nonnegative().default(0),
  lastReadPostId: z.string().nullable().optional(),
}).strict();
export const communityDetailSchema = z.object({
  community: communitySchema,
  assets: z.array(assetSchema).default([]),
}).strict();
export const createCommunityRequestSchema = z.object({
  name: z.string().trim().min(1).max(60),
  blurb: z.string().max(200).optional(),
  description: z.string().max(300).optional(),
  guidelines: z.string().max(5000).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  schoolName: z.string().max(200).optional(),
  isPublic: z.boolean().optional(),
  joinPolicy: z.enum(['open', 'request', 'invite-only']).optional(),
}).strict();
export const updateCommunityRequestSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  blurb: z.string().max(200).optional(),
  description: z.string().max(300).optional(),
  guidelines: z.string().max(5000).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  schoolName: z.string().max(200).optional(),
  avatar: z.url().optional(),
  bannerUrl: z.url().nullish(),
  removeBanner: z.boolean().optional(),
  isPublic: z.boolean().optional(),
  allowMemberCards: z.boolean().optional(),
  allowMemberAll: z.boolean().optional(),
  joinPolicy: z.enum(['open', 'request', 'invite-only']).optional(),
}).strict().refine(input => Object.keys(input).length > 0, 'Provide at least one field to update');
export const transferCommunityOwnershipRequestSchema = z.object({
  userId: idSchema,
}).strict();
export const updateCommunityMemberRequestSchema = z.object({
  role: z.enum(['admin', 'member']),
}).strict();
export const createCommunityInviteRequestSchema = z.object({
  maxUses: z.number().int().min(1).max(500).optional(),
  expiresIn: z.number().int().min(60).max(90 * 24 * 60 * 60).default(7 * 24 * 60 * 60),
}).strict();
export const communityInviteSchema = z.object({
  id: idSchema,
  maxUses: z.number().int().positive().nullable(),
  uses: z.number().int().nonnegative(),
  expiresAt: z.string().min(1),
  createdAt: z.string().min(1),
}).strict();
export const communityInviteListSchema = z.object({
  items: z.array(communityInviteSchema),
}).strict();
export const communityInviteCreateResponseSchema = z.object({
  id: idSchema,
  code: z.string().min(1),
  expiresAt: z.string().min(1),
  maxUses: z.number().int().positive().nullable(),
}).strict();
export const communityInvitePreviewSchema = z.object({
  id: idSchema,
  community: z.object({
    id: idSchema,
    slug: z.string().min(1).max(100),
    name: z.string().min(1).max(60),
    avatar: z.string().optional(),
    memberCount: z.number().int().nonnegative(),
  }).strict(),
  expiresAt: z.string().min(1),
}).strict();
export const deleteCommunityResponseSchema = z.object({
  ok: z.literal(true),
  scheduledFor: z.string().min(1),
}).strict();
export const communityImageResponseSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('icon'),
    iconUrl: z.string().url(),
    iconThumbUrl: z.string().url(),
    iconVersion: z.number().int().positive(),
  }).strict(),
  z.object({
    kind: z.literal('banner'),
    bannerUrl: z.string().url(),
  }).strict(),
]);
export const authRequestCodeRequestSchema = z.object({ email: emailSchema }).strict();
export const authGoogleStartQuerySchema = z
  .object({
    mode: z.enum(['login', 'signup']).default('login'),
  })
  .strict();
export const authGoogleCallbackQuerySchema = z
  .object({
    code: z.string().min(1).max(4096).optional(),
    state: z.string().min(32).max(256).optional(),
    error: z.string().max(128).optional(),
    scope: z.string().max(512).optional(),
    authuser: z.string().max(8).optional(),
    prompt: z.string().max(32).optional(),
    include_granted_scopes: z.string().max(8).optional(),
  })
  .strict();
export const authGoogleSignupTicketSchema = z
  .object({
    signupTicket: z.string().min(1).max(4096),
    schoolId: idSchema.optional(),
  })
  .strict();
export const authRequestCodeResponseSchema = z.object({ ok: z.literal(true) }).strict();
export const authVerifyCodeRequestSchema = z
  .object({
    email: emailSchema,
    code: codeSchema,
  })
  .strict();
export const authVerifyCodeResponseSchema = z.discriminatedUnion('isNewUser', [
  z.object({ isNewUser: z.literal(false), user: authUserSchema }).strict(),
  z.object({ isNewUser: z.literal(true), signupTicket: z.string().min(1).max(4096) }).strict(),
]);
export const authSignupRequestSchema = z
  .object({
    signupTicket: z.string().min(1).max(4096),
    username: usernameSchema,
    schoolId: idSchema,
    educationStatus: educationStatusSchema,
    dateOfBirth: dobSchema,
    avatarId: idSchema.optional(),
  })
  .strict();
export const authSignupResponseSchema = z.object({ user: authUserSchema }).strict();
export const authSessionSchema = z
  .object({
    id: idSchema,
    createdAt: z.string().min(1),
    lastUsedAt: z.string().min(1).nullable(),
    expiresAt: z.string().min(1),
    current: z.boolean(),
  })
  .strict();
export const usernameAvailableQuerySchema = z.object({ u: usernameSchema }).strict();
export const usernameAvailableResponseSchema = z.object({ available: z.boolean() }).strict();
export const schoolSearchQuerySchema = z.object({ q: z.string().trim().min(2).max(100) }).strict();
export const schoolSchema = z
  .object({
    id: idSchema,
    name: z.string().min(1).max(200),
    institutionType: institutionTypeSchema,
    ownership: institutionOwnershipSchema,
  })
  .strict();
export const uploadSignRequestSchema = z
  .object({
    kind: z.enum(['banner', 'post-media']),
  })
  .strict();
export const uploadSignResponseSchema = z
  .object({
    signature: z.string().min(1),
    timestamp: z.number().int().positive(),
    cloudName: z.string().min(1),
    apiKey: z.string().min(1),
    folder: z.string().min(1),
    uploadPreset: z.string().min(1).optional(),
  })
  .strict();

export const reactionScopeSchema = z.enum(['asset', 'dm']);
export const reactionRoomParamsSchema = z
  .object({
    roomId: idSchema,
  })
  .strict();
export const reactionMessageParamsSchema = z
  .object({
    messageId: idSchema,
    emoji: z.string().min(1).max(32),
  })
  .strict();
export const reactionMessageIdParamsSchema = z
  .object({
    messageId: idSchema,
  })
  .strict();
export const reactionMeBodySchema = z
  .object({
    emoji: z.string().min(1).max(32),
  })
  .strict();
export const reactionPathSchema = z
  .object({
    scope: reactionScopeSchema,
    roomId: idSchema,
    messageId: idSchema,
    emoji: z.string().min(1).max(32),
  })
  .strict();
export const reactionUsersQuerySchema = z
  .object({
    cursor: cursorSchema.optional(),
  })
  .strict();
export const reactionSummarySchema = z
  .object({
    emoji: z.string().min(1).max(32),
    count: z.number().int().positive(),
    me: z.boolean(),
  })
  .strict();
export const reactionSummaryResponseSchema = z
  .object({
    reactions: z.array(reactionSummarySchema),
  })
  .strict();
export const reactionUserSchema = z
  .object({
    id: idSchema,
    username: z.string().min(1).max(64),
    rank: z.string().min(1).default('nobis'),
    avatar: avatarReferenceSchema.optional(),
    me: z.boolean(),
  })
  .strict();
export const reactionRequestSchema = z
  .object({
    scope: reactionScopeSchema,
    roomId: idSchema,
    messageId: idSchema,
    emoji: z.string().min(1).max(32),
    add: z.boolean(),
    clientId: z.string().min(1).max(128),
  })
  .strict();
export const reactionUsersPageSchema = z
  .object({
    items: z.array(reactionUserSchema),
    nextCursor: cursorSchema.nullable().optional(),
  })
  .strict();
export const reactionUpdatedEventSchema = z
  .object({
    type: z.literal('reaction.updated'),
    scope: reactionScopeSchema,
    roomId: idSchema,
    messageId: idSchema,
    emoji: z.string().min(1).max(32),
    count: z.number().int().nonnegative(),
    op: z.enum(['add', 'remove']),
    userId: idSchema,
    clientId: z.string().max(128).optional(),
  })
  .strict();
export const reactionResyncEventSchema = z
  .object({
    type: z.literal('reaction.resync'),
    scope: reactionScopeSchema,
    roomId: idSchema,
    messages: z.array(
      z
        .object({
          messageId: idSchema,
          reactions: z.array(reactionSummarySchema),
        })
        .strict()
    ),
  })
  .strict();
export const reactionStreamEventSchema = z.discriminatedUnion('type', [
  reactionUpdatedEventSchema,
  reactionResyncEventSchema,
]);

export const mentionScopeSchema = z.enum(['asset', 'dm']);
export const MAX_MENTIONS = 5;

// --- Notification cards + @all (cluster assets only) ---
export const CARD_TONES = ['red', 'green', 'orange', 'blue', 'purple'] as const;
export const CARD_ART_KEYS = ['welcome', 'event', 'update', 'announcement', 'code', 'alert', 'hero'] as const;
export const cardArtSchema = z.enum(CARD_ART_KEYS).nullable();
export const cardIconSchema = z.string().trim().min(1).max(80).refine((value) => value.startsWith('lucide:') || value.startsWith('emoji:'), 'Icon must start with lucide: or emoji:').nullable();
export const cardToneSchema = z.enum(CARD_TONES);
export const CARD_MAX_TITLE = 60;
export const CARD_MAX_BODY = 300;
export const CARD_MAX_LINE_BREAKS = 8;
export const CARD_MAX_ATTACHMENTS = 4;
export const CARD_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const CARD_ATTACHMENT_TOTAL_MAX_BYTES = 25 * 1024 * 1024;
export const CARD_IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif'] as const;
export const CARD_FILE_EXTENSIONS = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'csv', 'zip'] as const;
export const cardAttachmentSchema = z.object({
  id: idSchema,
  kind: z.enum(['image', 'file']),
  name: z.string().min(1).max(160),
  sizeBytes: z.number().int().positive().max(CARD_ATTACHMENT_MAX_BYTES),
  mime: z.string().min(1).max(120),
  url: z.string().url(),
  thumbUrl: z.string().url().optional(),
  displayUrl: z.string().url().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
}).strict();
export const cardSchema = z.object({
  tone: cardToneSchema,
  title: z.string().min(1).max(CARD_MAX_TITLE),
  body: z.string().min(1).max(CARD_MAX_BODY).refine((value) => (value.match(/\n/g)?.length ?? 0) <= CARD_MAX_LINE_BREAKS, {
    message: `Text can have at most ${CARD_MAX_LINE_BREAKS} line breaks`,
  }),
  attachments: z.array(cardAttachmentSchema).max(CARD_MAX_ATTACHMENTS).default([]),
  art: cardArtSchema.optional().nullable(),
  icon: cardIconSchema.optional().nullable(),
  ctaLabel: z.string().max(24).optional().nullable(),
  ctaUrl: z.string().max(2048).optional().nullable(),
}).strict();
export const isSafeCardUrl = (value: string): boolean => {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return true;
  try {
    const url = new URL(trimmed);
    return url.protocol === 'https:';
  } catch {
    return false;
  }
};
export const createCardRequestSchema = z.object({
  tone: cardToneSchema,
  title: z.string().trim().max(CARD_MAX_TITLE).optional(),
  body: z.string().trim().max(CARD_MAX_BODY).refine((value) => !value || (value.match(/\n/g)?.length ?? 0) <= CARD_MAX_LINE_BREAKS, {
    message: `Text can have at most ${CARD_MAX_LINE_BREAKS} line breaks`,
  }).optional(),
  attachmentIds: z.array(idSchema).max(CARD_MAX_ATTACHMENTS).default([]),
  clientMsgId: z.string().min(1).max(128).optional(),
  art: cardArtSchema.optional().nullable(),
  icon: cardIconSchema.optional().nullable(),
  ctaLabel: z.string().trim().max(24).optional().nullable(),
  ctaUrl: z.string().trim().max(2048).optional().nullable(),
}).strict().refine((input) => Boolean((input.title ?? "").trim() || (input.body ?? "").trim()), {
  message: "A card needs a title or text",
  path: ["title"],
}).refine((input) => {
  if (input.ctaUrl == null || input.ctaUrl === '') return true;
  return isSafeCardUrl(input.ctaUrl);
}, {
  message: "Button link must be an https URL or an internal path",
  path: ["ctaUrl"],
}).refine((input) => {
  // ctaLabel and ctaUrl must be provided together
  const hasLabel = Boolean(input.ctaLabel && input.ctaLabel.trim());
  const hasUrl = Boolean(input.ctaUrl && input.ctaUrl.trim());
  return hasLabel === hasUrl;
}, {
  message: "Button needs both a label and a link",
  path: ["ctaUrl"],
});
export const stagedAttachmentSchema = z.object({
  id: idSchema,
  kind: z.enum(['image', 'file']),
  name: z.string().min(1).max(160),
  sizeBytes: z.number().int().positive(),
  mime: z.string().min(1).max(120),
  url: z.string().url(),
  thumbUrl: z.string().url().optional(),
  displayUrl: z.string().url().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
}).strict();
export const stagedAttachmentResponseSchema = stagedAttachmentSchema;
export const clusterAllPreferenceRequestSchema = z.object({ notifyAll: z.boolean() }).strict();
export const assetCardPermissionsSchema = z.object({
  canCreateCard: z.boolean(),
  canUseAll: z.boolean(),
  memberCount: z.number().int().nonnegative(),
}).strict();
export const mentionRecordSchema = z
  .object({
    messageId: idSchema,
    seq: z.number().int().positive(),
    createdAt: z.string().datetime(),
  })
  .strict();
export const mentionableMemberSchema = z
  .object({
    id: idSchema,
    username: z.string().min(1).max(64),
    rank: z.string().min(1).default('nobis'),
    avatar: avatarReferenceSchema.optional(),
    schoolName: z.string().max(200).optional(),
    role: z.enum(['owner', 'admin', 'member']).optional(),
    presence: z.enum(['online', 'offline']).optional(),
  })
  .strict();
export const mentionSeenRequestSchema = z.union([
  z.object({ messageIds: z.array(idSchema).min(1).max(200) }).strict(),
  z.object({ all: z.literal(true) }).strict(),
]);
export const mentionableQuerySchema = z
  .object({
    q: z.string().max(100).optional(),
    cursor: cursorSchema.optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();
export const mentionableMembersPageSchema = z
  .object({
    items: z.array(mentionableMemberSchema),
    nextCursor: cursorSchema.nullable().optional(),
  })
  .strict();
export const dmMessageQuerySchema = z
  .object({
    before: cursorSchema.optional(),
    after: cursorSchema.optional(),
    limit: z.coerce.number().int().positive().optional(),
  })
  .refine((query) => !(query.before && query.after), {
    message: 'before and after cannot be used together',
  })
  .strict();
export const DM_FIRST_PAGE = 30;
export const DM_OLDER_PAGE = 20;
export const DM_MAX_PAGE = 50;
export const dmMessageSchema = z
  .object({
    id: idSchema,
    conversationId: idSchema,
    senderId: idSchema,
    authorUsername: z.string().min(1).max(64).optional(),
    rank: z.string().min(1).optional(),
    authorAvatar: avatarReferenceSchema.optional(),
    clientMsgId: idSchema.optional(),
    sender: z.object({
      id: idSchema,
      username: z.string().min(1).max(64),
      rank: z.string().min(1),
      avatar: avatarReferenceSchema.optional(),
    }).strict().optional(),
    text: z.string().max(2000).default(''),
    createdAt: z.string(),
    status: z.enum(['sending', 'sent', 'failed', 'seen']).optional(),
    deleted: z.boolean().optional(),
    replyToId: idSchema.optional(),
    replyPreview: z
      .object({
        id: idSchema,
        authorUsername: z.string().min(1).max(64),
        rank: z.string().min(1).optional(),
        authorAvatar: avatarReferenceSchema.optional(),
        snippet: z.string(),
        deleted: z.boolean().optional(),
      })
      .optional(),
    reactions: z.array(reactionSummarySchema).optional(),
    mentionedUserIds: z.array(idSchema).optional(),
  })
  .strict();
export const searchQuerySchema = z.object({
  q: z.string().trim().max(100).default(''),
  type: z.enum(['people', 'communities']),
  limit: z.coerce.number().int().min(1).max(20).default(3),
  cursor: cursorSchema.optional(),
}).strict();
export const searchResultSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('person'),
    id: idSchema,
    username: z.string().min(1).max(64),
    rank: z.string().min(1),
    schoolName: z.string().max(200).optional(),
    avatar: avatarReferenceSchema.optional(),
    verifiedStudent: z.boolean().optional(),
    presence: z.enum(['online', 'offline']).optional(),
  }).strict(),
  z.object({
    kind: z.literal('community'),
    id: idSchema,
    name: z.string().min(1).max(200),
    slug: z.string().min(1).max(128),
    blurb: z.string().max(2000).optional(),
    memberCount: z.number().int().nonnegative().optional(),
    category: z.string().max(100).optional(),
    joined: z.boolean().optional(),
  }).strict(),
]);
export const searchPageSchema = z.object({
  items: z.array(searchResultSchema),
  nextCursor: cursorSchema.nullable(),
  hasMore: z.boolean(),
}).strict();
export const searchSuggestedSchema = z.object({
  people: z.array(searchResultSchema),
  communities: z.array(searchResultSchema),
}).strict();
export const upcomingEventSchema = z.object({
  id: idSchema,
  title: z.string().min(1).max(200),
  communityName: z.string().min(1).max(200),
  communitySlug: z.string().min(1).max(128),
  date: z.string().datetime(),
  time: z.string().optional(),
  place: z.string().optional(),
}).strict();
export const upcomingEventsPageSchema = z.object({
  items: z.array(upcomingEventSchema),
}).strict();
export const upcomingEventsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(20).default(3),
}).strict();
export const newSchoolQuerySchema = z.object({
  cursor: cursorSchema.optional(),
  limit: z.coerce.number().int().min(1).max(20).default(8),
}).strict();
export const newSchoolPersonSchema = z.object({
  id: idSchema,
  username: z.string().min(1).max(64),
  rank: z.string().min(1).default('nobis'),
  displayName: z.string().max(200).optional(),
  schoolName: z.string().max(200).optional(),
  avatar: avatarReferenceSchema.optional(),
  verifiedStudent: z.boolean().optional(),
}).strict();
export const newSchoolPageSchema = z.object({
  items: z.array(newSchoolPersonSchema),
  nextCursor: cursorSchema.nullable(),
  hasMore: z.boolean(),
}).strict();
export const discoverPersonSchema = z.object({
  id: idSchema,
  username: z.string().min(1).max(64),
  rank: z.string().min(1).default('nobis'),
  displayName: z.string().max(100).optional(),
  avatar: avatarReferenceSchema.optional(),
  schoolName: z.string().max(200).optional(),
  verifiedStudent: z.boolean().optional(),
  sharedCommunities: z.number().int().nonnegative().default(0),
  sharedInterests: z.array(z.string().max(64)).default([]),
  interests: z.array(z.string().max(64)).default([]),
  canMessage: z.boolean().default(false),
}).passthrough();
export const discoverBirthdayPersonSchema = z.object({
  id: idSchema,
  username: z.string().min(1).max(64),
  rank: z.string().min(1).default('nobis'),
  displayName: z.string().max(100).optional(),
  avatar: avatarReferenceSchema.optional(),
  verifiedStudent: z.boolean().optional(),
  isCurrentUser: z.boolean().optional(),
}).passthrough();
const discoverPeopleSectionSchema = z.object({
  id: z.literal("peopleYouMayKnow"),
  items: z.array(discoverPersonSchema),
}).passthrough();
const discoverBirthdaysSectionSchema = z.object({
  id: z.literal("birthdays"),
  items: z.array(discoverBirthdayPersonSchema),
}).passthrough();
const discoverGenericSectionSchema = z.object({
  id: z.string(),
  items: z.array(z.unknown()),
}).passthrough();
export const discoverResponseSchema = z.object({
  sections: z.array(z.union([discoverPeopleSectionSchema, discoverBirthdaysSectionSchema, discoverGenericSectionSchema])),
}).strict();
export const clientErrorReportRequestSchema = z.object({
  message: z.string().trim().min(1).max(1_000),
  route: z.string().trim().min(1).max(256),
  buildId: z.string().trim().min(1).max(128),
  stack: z.string().max(8_000).optional(),
  userAgent: z.string().max(512),
}).strict();
export const dmMessagesPageSchema = z
  .object({
    items: z.array(dmMessageSchema),
    nextCursor: cursorSchema.nullable(),
    hasMore: z.boolean(),
  })
  .strict();
export const dmStartRequestSchema = z
  .object({ username: z.string().trim().min(1).max(64) })
  .strict();
export const dmStartResponseSchema = z.object({ conversationId: idSchema }).strict();
export const dmConversationSchema = z
  .object({
    id: idSchema,
    participant: z
      .object({
        id: idSchema,
        username: z.string().min(1).max(64),
        rank: z.string().min(1).default('nobis'),
        avatar: avatarReferenceSchema.optional(),
      })
      .strict(),
    lastMessage: z.string().default(''),
    lastMessagePreview: z.string().default(''),
    lastMessageAt: z.string().datetime().optional(),
    unreadCount: z.number().int().nonnegative(),
    presence: z.enum(['online', 'offline']).optional(),
  })
  .strict();
export const dmConversationsResponseSchema = z
  .object({
    items: z.array(dmConversationSchema),
    page: z.object({ next: z.string().nullable(), prev: z.string().nullable() }).strict(),
  })
  .strict();
export const apiOkResponseSchema = z.object({ ok: z.literal(true) }).strict();
export const apiErrorEnvelopeSchema = z
  .object({
    error: z
      .object({
        code: z.string().min(1),
        message: z.string().min(1),
        field: z.string().nullable(),
        requestId: z.string().min(1),
        details: z.object({ rankRequired: z.string().optional() }).strict().optional(),
      })
      .strict(),
  })
  .strict();
export const unreadCountsSchema = z
  .object({
    unread: z.number().int().nonnegative(),
    mentions: z.number().int().nonnegative(),
  })
  .strict()
  .refine(({ unread, mentions }) => mentions <= unread, {
    message: 'Mention count cannot exceed unread count',
    path: ['mentions'],
  });
export const unreadSummarySchema = z
  .object({
    dm: unreadCountsSchema,
    assets: z.array(
      z
        .object({
          assetId: idSchema,
          communityId: idSchema,
          unread: z.number().int().nonnegative(),
          mentions: z.number().int().nonnegative(),
        })
        .strict()
        .refine(({ unread, mentions }) => mentions <= unread, {
          message: 'Mention count cannot exceed unread count',
          path: ['mentions'],
        })
    ),
  })
  .strict();

export const dmPolicySchema = z.enum(['communities', 'everyone', 'none']);
export const notificationSettingsSchema = z
  .object({
    directMessages: z.boolean(),
    mentions: z.boolean(),
    replies: z.boolean(),
    eventReminders: z.boolean(),
    communityAnnouncements: z.boolean(),
    birthdays: z.boolean(),
    reactions: z.boolean(),
    inApp: z.boolean(),
    email: z.boolean(),
  })
  .strict();
export const userSettingsSchema = z
  .object({
    dmPolicy: dmPolicySchema,
    showOnline: z.boolean(),
    showBirthday: z.boolean(),
    showCommunities: z.boolean(),
    discoverable: z.boolean().default(true),
    notifications: notificationSettingsSchema,
  })
  .strict();
export const userSettingsUpdateSchema = userSettingsSchema.partial().strict();
export const presenceHeartbeatRequestSchema = z
  .object({ active: z.boolean(), clientId: z.string().uuid() })
  .strict();
export const emailChangeStartSchema = z.object({ email: emailSchema }).strict();
export const emailChangeVerifySchema = z.object({ code: codeSchema }).strict();
export const feedbackCategorySchema = z.enum(['bug', 'idea', 'other']);
export const feedbackSchema = z
  .object({
    category: feedbackCategorySchema,
    message: z.string().trim().min(1).max(2000),
    screenshotUrl: z.string().max(2048).optional(),
  })
  .strict();
export const feedbackRequestSchema = feedbackSchema;
export const deleteAccountSchema = z.object({ username: usernameSchema }).strict();
export const sessionDeviceSchema = z
  .object({
    id: idSchema,
    createdAt: z.string().min(1),
    lastUsedAt: z.string().min(1).nullable(),
    expiresAt: z.string().min(1),
    current: z.boolean(),
    device: z.string().max(120),
    browser: z.string().max(120),
  })
  .strict();
export const communityNotificationSchema = z.enum(['all', 'mentions', 'muted']);
