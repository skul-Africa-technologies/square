import { config as shared } from "@square/shared";

const useMockSetting = process.env.NEXT_PUBLIC_USE_MOCK;

if (useMockSetting !== undefined && useMockSetting !== "true" && useMockSetting !== "false") {
  throw new Error('NEXT_PUBLIC_USE_MOCK must be set to "true" or "false".');
}

const useMock = useMockSetting === "true"
  || (useMockSetting === undefined && process.env.NODE_ENV !== "production");
const eventsEnabledSetting = process.env.NEXT_PUBLIC_EVENTS_ENABLED;
if (eventsEnabledSetting !== undefined && eventsEnabledSetting !== "true" && eventsEnabledSetting !== "false") {
  throw new Error('NEXT_PUBLIC_EVENTS_ENABLED must be set to "true" or "false".');
}
const eventsEnabled = eventsEnabledSetting === "true";

const featureNames = [
  "AUTH", "PROFILE", "SETTINGS", "COMMUNITIES", "ASSETS", "MESSAGES",
  "REACTIONS", "MENTIONS", "UNREAD", "DMS", "SEARCH", "DISCOVER", "NOTIFICATIONS",
  "EVENTS", "RANKS", "MODERATION", "MEDIA", "PROJECTS",
] as const;

type FeatureName = typeof featureNames[number];
const featureOverrides: Record<FeatureName, string | undefined> = {
  AUTH: process.env.NEXT_PUBLIC_USE_MOCK_AUTH,
  PROFILE: process.env.NEXT_PUBLIC_USE_MOCK_PROFILE,
  SETTINGS: process.env.NEXT_PUBLIC_USE_MOCK_SETTINGS,
  COMMUNITIES: process.env.NEXT_PUBLIC_USE_MOCK_COMMUNITIES,
  ASSETS: process.env.NEXT_PUBLIC_USE_MOCK_ASSETS,
  MESSAGES: process.env.NEXT_PUBLIC_USE_MOCK_MESSAGES,
  REACTIONS: process.env.NEXT_PUBLIC_USE_MOCK_REACTIONS,
  MENTIONS: process.env.NEXT_PUBLIC_USE_MOCK_MENTIONS,
  UNREAD: process.env.NEXT_PUBLIC_USE_MOCK_UNREAD,
  DMS: process.env.NEXT_PUBLIC_USE_MOCK_DMS,
  SEARCH: process.env.NEXT_PUBLIC_USE_MOCK_SEARCH,
  DISCOVER: process.env.NEXT_PUBLIC_USE_MOCK_DISCOVER,
  NOTIFICATIONS: process.env.NEXT_PUBLIC_USE_MOCK_NOTIFICATIONS,
  EVENTS: process.env.NEXT_PUBLIC_USE_MOCK_EVENTS,
  RANKS: process.env.NEXT_PUBLIC_USE_MOCK_RANKS,
  MODERATION: process.env.NEXT_PUBLIC_USE_MOCK_MODERATION,
  MEDIA: process.env.NEXT_PUBLIC_USE_MOCK_MEDIA,
  PROJECTS: process.env.NEXT_PUBLIC_USE_MOCK_PROJECTS,
};

function featureUseMock(name: FeatureName): boolean {
  const value = featureOverrides[name];
  if (value !== undefined && value !== "true" && value !== "false") {
    throw new Error(`NEXT_PUBLIC_USE_MOCK_${name} must be set to "true" or "false".`);
  }
  return value === "true" || (value === undefined && useMock);
}

export const mockFeatureFlags = Object.fromEntries(
  featureNames.map((name) => [name.toLowerCase(), featureUseMock(name)]),
) as Record<Lowercase<FeatureName>, boolean>;

export const appConfig = {
  ...shared,
  useMock,
  eventsEnabled,
  apiUrl: "/api",
  mockFeatureFlags,
};
