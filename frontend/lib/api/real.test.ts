import { afterEach, describe, expect, it, vi } from "vitest";
import { realApi } from "./real";

function jsonResponse(status: number, data: unknown) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("realApi session refresh", () => {
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("uses one refresh for simultaneous 401s from different requests", async () => {
    let assetAttempts = 0;
    let conversationAttempts = 0;
    let refreshCalls = 0;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/auth/refresh")) {
        refreshCalls += 1;
        return jsonResponse(200, { ok: true });
      }
      if (url.includes("/communities/community-1/assets")) {
        assetAttempts += 1;
        return assetAttempts === 1
          ? jsonResponse(401, { error: { code: "TOKEN_EXPIRED", message: "Expired" } })
          : jsonResponse(200, []);
      }
      if (url.includes("/dm/conversations")) {
        conversationAttempts += 1;
        return conversationAttempts === 1
          ? jsonResponse(401, { error: { code: "TOKEN_EXPIRED", message: "Expired" } })
          : jsonResponse(200, { items: [], page: { next: null, prev: null } });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(Promise.all([
      realApi.listCommunityAssets("community-1"),
      realApi.listConversations(),
    ])).resolves.toEqual([[], []]);

    expect(refreshCalls).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("uses the browser lock to coordinate separate tabs", async () => {
    const values = new Map<string, string>();
    let tail = Promise.resolve();
    const locks = {
      request: async <T>(_name: string, callback: () => Promise<T>): Promise<T> => {
        let release!: () => void;
        const next = new Promise<void>((resolve) => {
          release = resolve;
        });
        const previous = tail;
        tail = tail.then(() => next);
        await previous;
        try {
          return await callback();
        } finally {
          release();
        }
      },
    };
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      },
    });
    vi.stubGlobal("navigator", { locks });
    let refreshCalls = 0;
    const attempts = new Map<string, number>();
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/auth/refresh")) {
        refreshCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 10));
        return jsonResponse(200, { ok: true });
      }
      const count = (attempts.get(url) ?? 0) + 1;
      attempts.set(url, count);
      if (count === 1) {
        return jsonResponse(401, { error: { code: "TOKEN_EXPIRED", message: "Expired" } });
      }
      return url.includes("/dm/conversations")
        ? jsonResponse(200, { items: [], page: { next: null, prev: null } })
        : jsonResponse(200, []);
    });
    vi.stubGlobal("fetch", fetchMock);
    vi.resetModules();
    const firstTab = await import("./real");
    vi.resetModules();
    const secondTab = await import("./real");

    await expect(Promise.all([
      firstTab.realApi.listCommunityAssets("community-1"),
      secondTab.realApi.listConversations(),
    ])).resolves.toEqual([[], []]);

    expect(refreshCalls).toBe(1);
  });

  it("redirects to login when refresh returns 401", async () => {
    const replace = vi.fn();
    vi.stubGlobal("window", {
      localStorage: { getItem: () => null, setItem: vi.fn() },
      location: { pathname: "/home", replace },
    });
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(401, { error: { code: "TOKEN_EXPIRED", message: "Expired" } }))
      .mockResolvedValueOnce(jsonResponse(401, { error: { code: "SESSION_EXPIRED", message: "Expired" } }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(realApi.listConversations()).rejects.toMatchObject({ status: 401 });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(replace).toHaveBeenCalledWith("/login");
  });

  it("keeps authenticated responses working when lifecycle browser APIs are unavailable", async () => {
    vi.stubGlobal("window", { localStorage: { getItem: () => null, setItem: vi.fn() } });
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response("[]", {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "X-Square-Access-Expires-At": String(Date.now() + 15 * 60 * 1000),
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(realApi.listCommunityAssets("community-1")).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("preserves the refresh 401 when the test runtime has no location object", async () => {
    vi.stubGlobal("window", { localStorage: { getItem: () => null, setItem: vi.fn() } });
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(401, { error: { code: "TOKEN_EXPIRED", message: "Expired" } }))
      .mockResolvedValueOnce(jsonResponse(401, { error: { code: "SESSION_EXPIRED", message: "Expired" } }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(realApi.listConversations()).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not redirect to login when refresh has a network failure", async () => {
    const replace = vi.fn();
    vi.stubGlobal("window", {
      localStorage: { getItem: () => null, setItem: vi.fn() },
      location: { pathname: "/home", replace },
    });
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(401, { error: { code: "TOKEN_EXPIRED", message: "Expired" } }))
      .mockRejectedValueOnce(new TypeError("network disconnected"))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }))
      .mockResolvedValueOnce(jsonResponse(200, { items: [], page: { next: null, prev: null } }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(realApi.listConversations()).resolves.toEqual([]);

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(replace).not.toHaveBeenCalled();
  });

  it("retries transient refresh responses without logging the user out", async () => {
    vi.useFakeTimers();
    const replace = vi.fn();
    vi.stubGlobal("window", {
      localStorage: { getItem: () => null, setItem: vi.fn() },
      location: { pathname: "/home", replace },
    });
    let refreshCalls = 0;
    const transientStatuses = [429, 502, 503];
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      if (String(input).includes("/auth/refresh")) {
        const status = transientStatuses[refreshCalls];
        refreshCalls += 1;
        return status
          ? jsonResponse(status, { error: { code: "service_unavailable", message: "Starting" } })
          : jsonResponse(200, { ok: true });
      }
      return refreshCalls === 0
        ? jsonResponse(401, { error: { code: "TOKEN_EXPIRED", message: "Expired" } })
        : jsonResponse(200, { items: [], page: { next: null, prev: null } });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = realApi.listConversations();
    await vi.advanceTimersByTimeAsync(20_000);
    await expect(result).resolves.toEqual([]);

    expect(refreshCalls).toBe(4);
    expect(replace).not.toHaveBeenCalled();
  });

  it("does not log out for an unrecognized refresh 401 code", async () => {
    vi.useFakeTimers();
    const replace = vi.fn();
    vi.stubGlobal("window", {
      localStorage: { getItem: () => null, setItem: vi.fn() },
      location: { pathname: "/home", replace },
    });
    let refreshCalls = 0;
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      if (String(input).includes("/auth/refresh")) {
        refreshCalls += 1;
        return jsonResponse(401, { error: { code: "unauthenticated", message: "Unknown" } });
      }
      return jsonResponse(401, { error: { code: "TOKEN_EXPIRED", message: "Expired" } });
    });
    vi.stubGlobal("fetch", fetchMock);

    const assertion = expect(realApi.listConversations()).rejects.toMatchObject({ status: 401 });
    await vi.advanceTimersByTimeAsync(20_000);
    await assertion;

    expect(refreshCalls).toBe(4);
    expect(replace).not.toHaveBeenCalled();
  });

  it("refreshes once and retries an authenticated request after a 401", async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(401, { error: { code: "unauthenticated", message: "Expired" } }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }))
      .mockResolvedValueOnce(jsonResponse(200, []));
    vi.stubGlobal("fetch", fetchMock);

    await expect(realApi.listCommunityAssets("community-1")).resolves.toEqual([]);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[1][0])).toContain("/auth/refresh");
    expect(String(fetchMock.mock.calls[2][0])).toContain("/communities/community-1/assets");
  });
});

describe("realApi idempotent GET retries", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("realApi client version metadata", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("requests and validates the public client-version contract", async () => {
      const versionInfo = { minClientVersion: "1.0.0", latestVersion: "1.2.0" };
      const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(jsonResponse(200, versionInfo));
      vi.stubGlobal("fetch", fetchMock);

      await expect(realApi.getClientVersion()).resolves.toEqual(versionInfo);
      expect(String(fetchMock.mock.calls[0][0])).toContain("/meta/client");
      expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get("X-Client-Version")).toBeTruthy();
    });
  });

  it("surfaces server errors without transport retries", async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(503, { error: { code: "unavailable", message: "Unavailable" } }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(realApi.listCommunityAssets("community-1")).rejects.toMatchObject({
      code: "unavailable",
      status: 503,
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls.every(([, init]) => init?.method === "GET")).toBe(true);
  });

  it("retries network failures but deduplicates identical in-flight GETs", async () => {
    let resolveFetch: ((response: Response) => void) | undefined;
    const fetchMock = vi.fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError("network disconnected"))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      }));
    vi.stubGlobal("fetch", fetchMock);

    const first = realApi.listConversations();
    await new Promise((resolve) => setTimeout(resolve, 300));
    const second = realApi.listConversations();
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    resolveFetch?.(jsonResponse(200, { items: [], page: { next: null, prev: null } }));

    await expect(Promise.all([first, second])).resolves.toEqual([[], []]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("adapts the paginated empty conversations response to the existing UI array", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse(200, { items: [], page: { next: null, prev: null } })
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(realApi.listConversations()).resolves.toEqual([]);
  });

  it("does not retry mutations", async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(503, { error: { code: "unavailable", message: "Unavailable" } }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(realApi.sendFeedback({ category: "idea", message: "feedback" })).rejects.toMatchObject({
      code: "unavailable",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]?.method).toBe("POST");
  });
});

describe("realApi authentication errors", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("unwraps the backend error envelope for invalid verification codes", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(jsonResponse(400, {
      error: {
        code: "code_invalid",
        message: "That code is invalid",
        field: "code",
        requestId: "request-1",
      },
    }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(realApi.verifyCode("person@example.com", "000000")).rejects.toMatchObject({
      code: "code_invalid",
      message: "That code is invalid",
      field: "code",
    });
  });
});

describe("realApi institution search", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("searches the database-backed institution directory", async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(200, [{
        id: "fut-minna",
        name: "FUT Minna",
        institutionType: "university",
        ownership: "federal",
      }]));
    vi.stubGlobal("fetch", fetchMock);

    await expect(realApi.listSchools(" FUT ")).resolves.toEqual([{
      id: "fut-minna",
      name: "FUT Minna",
      institutionType: "university",
      ownership: "federal",
    }]);

    expect(String(fetchMock.mock.calls[0][0])).toContain("/schools?q=FUT");
  });
});

describe("realApi reactions", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses PUT for a validated emoji and DELETE without a body for removal", async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(200, { reactions: [] }))
      .mockResolvedValueOnce(jsonResponse(200, { reactions: [] }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(realApi.setMyReaction("dm", "dm1", "m1", "", "set-key"))
      .rejects.toThrow(/non-empty emoji/);
    expect(fetchMock).not.toHaveBeenCalled();

    await realApi.setMyReaction("dm", "dm1", "m1", "🔥", "set-key");
    await realApi.removeMyReaction("dm", "dm1", "m1", "remove-key");

    const [setUrl, setInit] = fetchMock.mock.calls[0];
    expect(String(setUrl)).toContain("/dm/messages/m1/reactions/me");
    expect(setInit?.method).toBe("PUT");
    expect(JSON.parse(String(setInit?.body))).toEqual({ emoji: "🔥" });

    const [removeUrl, removeInit] = fetchMock.mock.calls[1];
    expect(String(removeUrl)).toContain("/dm/messages/m1/reactions/me");
    expect(removeInit?.method).toBe("DELETE");
    expect(removeInit?.body).toBeUndefined();
  });
});

describe("realApi sessions", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("lists sessions and calls the revocation and logout endpoints", async () => {
    const sessions = [{
      id: "session-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      lastUsedAt: null,
      expiresAt: "2026-02-01T00:00:00.000Z",
      current: true,
    }];
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(200, sessions))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(realApi.listSessions()).resolves.toEqual(sessions);
    await expect(realApi.revokeSession("session-1")).resolves.toBeUndefined();
    await expect(realApi.logout()).resolves.toBeUndefined();
    await expect(realApi.logoutAll()).resolves.toBeUndefined();

    expect(String(fetchMock.mock.calls[0][0])).toContain("/auth/sessions");
    expect(String(fetchMock.mock.calls[1][0])).toContain("/auth/sessions/session-1");
    expect(String(fetchMock.mock.calls[2][0])).toContain("/auth/logout");
    expect(String(fetchMock.mock.calls[3][0])).toContain("/auth/logout-all");
    for (const [, init] of fetchMock.mock.calls.slice(1)) {
      expect(new Headers(init?.headers).has("Content-Type")).toBe(false);
    }
  });

  it("validates the session-device and email-change contracts", async () => {
    const devices = [{
      id: "session-1",
      createdAt: "2026-01-01T00:00:00.000Z",
      lastUsedAt: null,
      expiresAt: "2026-02-01T00:00:00.000Z",
      current: true,
      device: "Mac",
      browser: "Chrome",
    }];
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(200, devices))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(realApi.listSessionDevices()).resolves.toEqual(devices);
    await expect(realApi.startEmailChange("new@example.com")).resolves.toEqual({ ok: true });
    await expect(realApi.verifyEmailChange("123456")).resolves.toEqual({ ok: true });
    await expect(realApi.verifyEmailChange("123")).rejects.toThrow();

    expect(String(fetchMock.mock.calls[0][0])).toContain("/me/sessions");
    expect(String(fetchMock.mock.calls[1][0])).toContain("/me/email-change/start");
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({ email: "new@example.com" });
    expect(String(fetchMock.mock.calls[2][0])).toContain("/me/email-change/verify");
  });
});

describe("realApi settings", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("validates public settings requests and responses", async () => {
    const settings = {
      dmPolicy: "communities" as const,
      showOnline: false,
      showBirthday: true,
      showCommunities: true,
      discoverable: true,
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
    };
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(200, settings))
      .mockResolvedValueOnce(jsonResponse(200, settings));
    vi.stubGlobal("fetch", fetchMock);

    await expect(realApi.getSettings()).resolves.toEqual(settings);
    await expect(realApi.updateSettings(settings)).resolves.toEqual(settings);
    await expect(realApi.updateSettings({ showBirthday: "yes" } as never)).rejects.toThrow();

    expect(String(fetchMock.mock.calls[0][0])).toContain("/me/settings");
    expect(String(fetchMock.mock.calls[1][0])).toContain("/me/settings");
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual(settings);
  });
});
