import { afterEach, describe, expect, it, vi } from "vitest";
import type { DatabaseService, RedisService } from "@square/kernel";
import { PresenceService } from "../src/presence.service";

function createPresence(
  rows: Array<{ id: string; appear_offline: boolean }>,
  activeSessions = 1,
  lastActive: string | null = null,
) {
  const query = vi.fn(async (..._args: unknown[]) => ({ rows, rowCount: rows.length }));
  const redis = {
    client: {
      zremrangebyscore: vi.fn(async () => 0),
      zadd: vi.fn(async () => 1),
      pexpire: vi.fn(async () => 1),
      zrem: vi.fn(async () => 1),
      zcard: vi.fn(async () => activeSessions),
      get: vi.fn(async () => lastActive),
      set: vi.fn(async () => "OK"),
    },
  } as unknown as RedisService;
  return {
    service: new PresenceService({ pool: { query } } as unknown as DatabaseService, redis),
    query,
    client: redis.client as unknown as {
      zadd: ReturnType<typeof vi.fn>;
      pexpire: ReturnType<typeof vi.fn>;
      get: ReturnType<typeof vi.fn>;
      set: ReturnType<typeof vi.fn>;
      zrem: ReturnType<typeof vi.fn>;
    },
  };
}

afterEach(() => vi.restoreAllMocks());

describe("PresenceService", () => {
  it("tracks active sessions with an expiring Redis score and refreshes last seen", async () => {
    vi.spyOn(Date, "now").mockReturnValue(10_000);
    const { service, client } = createPresence([]);

    await service.heartbeat("user-1", "session-1", true);

    expect(client.zadd).toHaveBeenCalledWith("presence:active:user-1", "80000", "session-1");
    expect(client.pexpire).toHaveBeenCalledWith("presence:active:user-1", 140_000);
    expect(client.set).toHaveBeenCalledWith(
      "presence:last-active:user-1",
      new Date(10_000).toISOString(),
      "EX",
      90 * 24 * 60 * 60,
    );
  });

  it("reports active users online only when their saved preference allows it", async () => {
    const { service } = createPresence([
      { id: "visible", appear_offline: false },
      { id: "hidden", appear_offline: true },
    ]);

    await expect(service.effectiveFor("viewer", ["visible", "hidden"])).resolves.toEqual({
      visible: "online",
      hidden: "offline",
    });
  });

  it("reports expired sessions offline and omits users filtered by block policy", async () => {
    const { service, query, client } = createPresence(
      [{ id: "expired", appear_offline: false }],
      0,
      "2026-02-01T10:00:00.000Z",
    );

    await expect(service.effectiveFor("viewer", ["expired", "blocked"])).resolves.toEqual({
      expired: "offline",
    });
    expect(query.mock.calls[0]?.[0]).toContain("users.blocks");
    expect(query.mock.calls[0]?.[0]).toContain("block.blocker_id=$2");
    expect(client.set).toHaveBeenCalledWith(
      "presence:last-seen:expired",
      "2026-02-01T10:00:00.000Z",
      "EX",
      90 * 24 * 60 * 60,
    );
  });

  it("records last seen when the final session disconnects", async () => {
    const { service, client } = createPresence([], 0);

    await service.heartbeat("user-1", "session-1", false);

    expect(client.zrem).toHaveBeenCalledWith("presence:active:user-1", "session-1");
    expect(client.get).toHaveBeenCalledWith("presence:last-active:user-1");
    expect(client.set).toHaveBeenCalledWith(
      "presence:last-seen:user-1",
      expect.any(String),
      "EX",
      90 * 24 * 60 * 60,
    );
  });
});
