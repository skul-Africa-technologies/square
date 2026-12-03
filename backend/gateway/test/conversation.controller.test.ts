import { describe, expect, it, vi } from "vitest";
import type { BackendConfig, DatabaseService, RedisService } from "@square/kernel";
import { ConversationController } from "../src/conversation.controller";

function testController(config: Pick<BackendConfig, "DM_ENABLED"> = { DM_ENABLED: true }) {
  const query = vi.fn(async (..._args: unknown[]) => ({
    rows: [] as Record<string, unknown>[],
    rowCount: 0,
  }));
  const transactionQuery = vi.fn(async (..._args: unknown[]) => ({
    rows: [] as Record<string, unknown>[],
    rowCount: 0,
  }));
  const database = {
    pool: {
      query,
    },
    transaction: vi.fn(async (work: (client: unknown) => Promise<unknown>) =>
      work({
        query: transactionQuery,
      }),
    ),
  } as unknown as DatabaseService;
  const redis = {
    client: {
      hincrby: vi.fn(async () => 1),
    },
  } as unknown as RedisService;
  const rankLoad = vi.fn(async () => new Map<string, string>());
  return {
    controller: new ConversationController(database, redis, config, { load: rankLoad } as never),
    query,
    transactionQuery,
    rankLoad,
  };
}

describe("ConversationController", () => {
  it("rejects empty chat messages", async () => {
    const { controller } = testController();
    await expect(controller.sendChat("asset-1", {
      user: { id: "user-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
    } as never, { body: "   " })).rejects.toMatchObject({
      status: 400,
      code: "validation_failed",
    });
  });

  it("rejects oversized chat messages", async () => {
    const { controller } = testController();
    await expect(controller.sendChat("asset-1", {
      user: { id: "user-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
    } as never, { body: "x".repeat(2001) })).rejects.toMatchObject({
      status: 400,
      code: "message_too_long",
    });
  });

  it("rejects a chat message that exceeds the server-side mention cap", async () => {
    const { controller, transactionQuery } = testController();
    await expect(controller.sendChat("asset-1", {
      user: { id: "user-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
    } as never, { body: "@alice @brian @chika @david @emeka @fatima" })).rejects.toMatchObject({
      status: 400,
      code: "too_many_mentions",
    });
    expect(transactionQuery).not.toHaveBeenCalled();
  });

  it("enforces every DM policy value and re-checks policy for an existing conversation", async () => {
    const allowed = testController();
    allowed.query
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [{ dm_privacy: "everyone" }], rowCount: 1 });
    const policyCheck = (allowed.controller as unknown as {
      assertDmAllowed: (senderId: string, peerId: string) => Promise<void>;
    }).assertDmAllowed.bind(allowed.controller);
    await expect(policyCheck("sender", "peer")).resolves.toBeUndefined();

    const blockedByPolicy = testController();
    blockedByPolicy.query
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [{ dm_privacy: "none" }], rowCount: 1 });
    const blockedCheck = (blockedByPolicy.controller as unknown as {
      assertDmAllowed: (senderId: string, peerId: string) => Promise<void>;
    }).assertDmAllowed.bind(blockedByPolicy.controller);
    await expect(blockedCheck("sender", "peer")).rejects.toMatchObject({ status: 403, code: "dm_closed" });

    const shared = testController();
    shared.query
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [{ dm_privacy: "shared" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ shared: true }], rowCount: 1 });
    const sharedCheck = (shared.controller as unknown as {
      assertDmAllowed: (senderId: string, peerId: string) => Promise<void>;
    }).assertDmAllowed.bind(shared.controller);
    await expect(sharedCheck("sender", "peer")).resolves.toBeUndefined();

    const changed = testController();
    changed.query
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [{ dm_privacy: "everyone" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [{ dm_privacy: "none" }], rowCount: 1 });
    const changedCheck = (changed.controller as unknown as {
      assertDmAllowed: (senderId: string, peerId: string) => Promise<void>;
    }).assertDmAllowed.bind(changed.controller);
    await expect(changedCheck("sender", "peer")).resolves.toBeUndefined();
    await expect(changedCheck("sender", "peer")).rejects.toMatchObject({ status: 403, code: "dm_closed" });
  });

  it("rejects a DM when only one participant has blocked the other", async () => {
    const { controller, query } = testController();
    query.mockResolvedValueOnce({ rows: [{ blocked: true }], rowCount: 1 });
    const policyCheck = (controller as unknown as {
      assertDmAllowed: (senderId: string, peerId: string) => Promise<void>;
    }).assertDmAllowed.bind(controller);
    await expect(policyCheck("sender", "peer")).rejects.toMatchObject({ status: 403, code: "dm_blocked" });
    expect(query.mock.calls[0][0]).toContain("blocker_id=$1 AND blocked_id=$2");
    expect(query.mock.calls[0][1]).toEqual(["sender", "peer"]);
  });

  it("uses the latest chat sequence when the frontend omits a read cursor", async () => {
    const { controller, query } = testController();
    query
      .mockResolvedValueOnce({ rows: [{ latest_seq: 8 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    await controller.markAssetRead("asset-1", {
      user: { id: "user-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
    } as never, undefined);

    expect(query.mock.calls[1][1]).toEqual(["asset-1", "user-1", 8]);
  });

  it("rejects direct-message access when the feature is disabled", async () => {
    const { controller } = testController({ DM_ENABLED: false });
    await expect(controller.dmList({
      user: { id: "user-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
    } as never)).rejects.toMatchObject({ status: 403, code: "dm_closed" });
  });

  it("returns a schema-validated empty page for a new member with no conversations", async () => {
    const { controller, query, rankLoad } = testController();

    await expect(controller.dmList({
      user: { id: "new-user", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
    } as never)).resolves.toEqual({
      items: [],
      page: { next: null, prev: null },
    });
    expect(query).toHaveBeenCalledOnce();
    expect(rankLoad).toHaveBeenCalledWith([]);
  });

  it("returns zero unread counts for a new member with no memberships or conversations", async () => {
    const { controller, query } = testController();

    await expect(controller.unreadSummary({
      user: { id: "new-user", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
    } as never)).resolves.toEqual({
      dm: { unread: 0, mentions: 0 },
      assets: [],
    });
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("returns an empty mentions list for a member with no mentions", async () => {
    const { controller } = testController();

    await expect(controller.chatMentions("asset-1", {
      user: { id: "new-user", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
    } as never)).resolves.toEqual([]);
  });
});
