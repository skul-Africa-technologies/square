import { config as shared } from "@square/shared";

const useMockSetting = process.env.NEXT_PUBLIC_USE_MOCK;
const apiUrl = process.env.NEXT_PUBLIC_API_URL;

if (useMockSetting !== undefined && useMockSetting !== "true" && useMockSetting !== "false") {
  throw new Error('NEXT_PUBLIC_USE_MOCK must be set to "true" or "false".');
}

if (useMockSetting === "false" && !apiUrl) {
  throw new Error("NEXT_PUBLIC_API_URL is required when NEXT_PUBLIC_USE_MOCK=false.");
}

const featureNames = [
  "AUTH", "PROFILE", "SETTINGS", "COMMUNITIES", "ASSETS", "MESSAGES",
  "REACTIONS", "MENTIONS", "DMS", "SEARCH", "DISCOVER", "NOTIFICATIONS",
  "EVENTS", "RANKS", "MODERATION", "MEDIA", "PROJECTS",
] as const;

type FeatureName = typeof featureNames[number];
function featureUseMock(name: FeatureName): boolean {
  const value = process.env[`NEXT_PUBLIC_USE_MOCK_${name}`];
  if (value !== undefined && value !== "true" && value !== "false") {
    throw new Error(`NEXT_PUBLIC_USE_MOCK_${name} must be set to "true" or "false".`);
  }
  return value === "true" || (value === undefined && (useMockSetting === "true" || (useMockSetting === undefined && !apiUrl)));
}

export const mockFeatureFlags = Object.fromEntries(
  featureNames.map((name) => [name.toLowerCase(), featureUseMock(name)]),
) as Record<Lowercase<FeatureName>, boolean>;

export const appConfig = {
  ...shared,
  useMock: useMockSetting === "true" || (useMockSetting === undefined && !apiUrl),
  apiUrl: apiUrl || "",
  mockFeatureFlags,
};
