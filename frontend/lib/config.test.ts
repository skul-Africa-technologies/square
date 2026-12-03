import { afterEach, describe, expect, it, vi } from "vitest";

describe("mock feature flags", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("uses a statically inlinable feature override over the global setting", async () => {
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK", "false");
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK_DMS", "true");
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK_UNREAD", "false");
    vi.resetModules();

    const { mockFeatureFlags } = await import("./config");

    expect(mockFeatureFlags.dms).toBe(true);
    expect(mockFeatureFlags.auth).toBe(false);
    expect(mockFeatureFlags.unread).toBe(false);
  });

  it("defaults unread to the global mock setting", async () => {
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK", "true");
    vi.resetModules();

    const { mockFeatureFlags } = await import("./config");

    expect(mockFeatureFlags.unread).toBe(true);
  });
});
