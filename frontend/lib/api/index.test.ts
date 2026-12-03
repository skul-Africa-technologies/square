import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("feature-specific API routing", () => {
  it("uses the unread override without switching mentions off mock", async () => {
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK", "true");
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK_UNREAD", "false");
    vi.resetModules();
    const [{ api }, { realApi }, { mockApi }] = await Promise.all([
      import("./index"),
      import("./real"),
      import("./mock"),
    ]);
    const realUnread = vi.spyOn(realApi, "unreadCount").mockResolvedValue({ unread: 3, mentions: 1 });
    const mockUnread = vi.spyOn(mockApi, "unreadCount").mockResolvedValue({ unread: 0, mentions: 0 });
    const mockMentions = vi.spyOn(mockApi, "listMentions").mockResolvedValue([]);

    await expect(api.unreadCount()).resolves.toEqual({ unread: 3, mentions: 1 });
    await api.listMentions("dm", "conversation-1");

    expect(realUnread).toHaveBeenCalledOnce();
    expect(mockUnread).not.toHaveBeenCalled();
    expect(mockMentions).toHaveBeenCalledOnce();
  });

  it("routes avatar signing through profile while keeping other media mocked", async () => {
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK", "true");
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK_PROFILE", "false");
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK_MEDIA", "true");
    vi.resetModules();
    const [{ api }, { realApi }, { mockApi }] = await Promise.all([
      import("./index"),
      import("./real"),
      import("./mock"),
    ]);
    const response = {
      signature: "signature",
      timestamp: 1,
      cloudName: "cloud",
      apiKey: "key",
      folder: "avatars",
    };
    const realSign = vi.spyOn(realApi, "signUpload").mockResolvedValue(response);
    const mockSign = vi.spyOn(mockApi, "signUpload").mockResolvedValue(response);

    await api.signUpload({ kind: "avatar" });
    await api.signUpload({ kind: "post-media" });

    expect(realSign).toHaveBeenCalledWith({ kind: "avatar" });
    expect(mockSign).toHaveBeenCalledWith({ kind: "post-media" });
  });

  it("uses real auth, profile, settings, reactions, and unread while leaving messages mocked", async () => {
    vi.stubEnv("NEXT_PUBLIC_USE_MOCK", "true");
    for (const feature of ["AUTH", "PROFILE", "SETTINGS", "REACTIONS", "UNREAD"]) {
      vi.stubEnv(`NEXT_PUBLIC_USE_MOCK_${feature}`, "false");
    }
    vi.resetModules();
    const [{ api }, { realApi }, { mockApi }] = await Promise.all([
      import("./index"),
      import("./real"),
      import("./mock"),
    ]);
    const realMethods = [
      vi.spyOn(realApi, "requestCode").mockResolvedValue({ ok: true }),
      vi.spyOn(realApi, "me").mockResolvedValue({ id: "user-1", username: "test-user", rank: "nobis", verifiedStudent: false, joinedAt: "2026-01-01T00:00:00.000Z" }),
      vi.spyOn(realApi, "getSettings").mockResolvedValue({ dmPolicy: "none", showOnline: false, showBirthday: false, showCommunities: false, discoverable: false, notifications: { directMessages: false, mentions: false, replies: false, eventReminders: false, communityAnnouncements: false, birthdays: false, reactions: false, inApp: false, email: false } }),
      vi.spyOn(realApi, "setMyReaction").mockResolvedValue({ reactions: [] }),
      vi.spyOn(realApi, "unreadCount").mockResolvedValue({ unread: 2, mentions: 1 }),
    ];
    const mockMessages = vi.spyOn(mockApi, "listMessages").mockResolvedValue({ items: [] });

    await api.requestCode("member@example.org");
    await api.me();
    await api.getSettings();
    await api.setMyReaction("dm", "conversation-1", "message-1", "🔥", "client-1");
    await api.unreadCount();
    await api.listMessages("conversation-1");

    for (const method of realMethods) expect(method).toHaveBeenCalledOnce();
    expect(mockMessages).toHaveBeenCalledOnce();
  });
});
