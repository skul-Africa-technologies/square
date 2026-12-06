import { describe, expect, it, vi } from "vitest";
import type { BackendConfig, DatabaseService, RedisService } from "@square/kernel";
import { DM_FIRST_PAGE, DM_MAX_PAGE, DM_OLDER_PAGE } from "@square/shared";
import { ConversationController } from "../src/conversation.controller";

function testController(config: Partial<Pick<
  BackendConfig,
  "DM_ENABLED" | "DM_FIRST_PAGE" | "DM_OLDER_PAGE" | "DM_MAX_PAGE"
>> = {}) {
  const fullConfig = {
    DM_ENABLED: true,
    DM_FIRST_PAGE,
    DM_OLDER_PAGE,
    DM_MAX_PAGE,
    ...config,
  };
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
  const consume = vi.fn(async () => ({ allowed: true, retryAfterMs: 0 }));
  return {
    controller: new ConversationController(
      database,
      redis,
      fullConfig,
      { load: rankLoad } as never,
      { consume } as never,
    ),
    query,
    transactionQuery,
    rankLoad,
    consume,
    redis,
    hincrby: (redis as unknown as { client: { hincrby: ReturnType<typeof vi.fn> } }).client.hincrby,
  };
}

function messageRow(seq: number) {
  return {
    id: `message-${seq}`,
    seq,
    conversation_id: "conversation-1",
    author_id: "sender-1",
    sender_id: "sender-1",
    author_username: "sender",
    body: `message ${seq}`,
    created_at: new Date(Date.UTC(2025, 0, 1, 0, 0, seq)),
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

  it("returns only the latest 30 DM messages by default with a keyset cursor", async () => {
      const { controller, query, consume } = testController();
      query
        .mockResolvedValueOnce({ rows: [{}], rowCount: 1 })
        .mockResolvedValueOnce({ rows: Array.from({ length: 31 }, (_, index) => messageRow(31 - index)), rowCount: 31 });

      const result = await controller.dmMessages("conversation-1", {
        user: { id: "reader-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
      } as never, undefined, undefined, undefined);

      expect(result.items).toHaveLength(30);
      expect(result.items[0].id).toBe("message-2");
      expect(result.items[29].id).toBe("message-31");
      expect(result).toMatchObject({ nextCursor: "message-2", hasMore: true });
      expect(query.mock.calls[1][0]).toContain("(m.seq,m.id) < ($2::bigint,$3::text)");
      expect(query.mock.calls[1][0]).not.toMatch(/\bOFFSET\b/i);
      expect(query.mock.calls[1][1]).toEqual(["conversation-1", null, null, 31]);
      expect(consume).toHaveBeenCalledWith("dm-messages-read", "reader-1", { limit: 120, windowMs: 60_000 });
    });

  it("clamps DM message limits above 50", async () => {
      const { controller, query } = testController();
      query
        .mockResolvedValueOnce({ rows: [{}], rowCount: 1 })
        .mockResolvedValueOnce({ rows: Array.from({ length: 51 }, (_, index) => messageRow(51 - index)), rowCount: 51 });

      const result = await controller.dmMessages("conversation-1", {
        user: { id: "reader-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
      } as never, undefined, undefined, "500");

      expect(result.items).toHaveLength(50);
      expect(query.mock.calls[1][1]).toEqual(["conversation-1", null, null, 51]);
    });

  it.each([30, 31, 50])("uses stable before-cursor boundaries for %i rows", async (rowCount) => {
      const { controller, query } = testController();
      query
        .mockResolvedValueOnce({ rows: [{}], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [{ id: "cursor-message", seq: "50" }], rowCount: 1 })
        .mockResolvedValueOnce({
          rows: Array.from({ length: rowCount }, (_, index) => messageRow(49 - index)),
          rowCount,
        });

      const result = await controller.dmMessages("conversation-1", {
        user: { id: "reader-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
      } as never, "cursor-message", undefined, "30");

      expect(query.mock.calls[2][0]).toContain("(m.seq,m.id) < ($2::bigint,$3::text)");
      expect(query.mock.calls[2][1]).toEqual(["conversation-1", "50", "cursor-message", 31]);
      expect(result.items).toHaveLength(Math.min(rowCount, 30));
      expect(result.hasMore).toBe(rowCount > 30);
    });

    it("uses the configured 20-message size when a before cursor omits limit", async () => {
      const { controller, query } = testController();
      query
        .mockResolvedValueOnce({ rows: [{}], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [{ id: "cursor-message", seq: "50" }], rowCount: 1 })
        .mockResolvedValueOnce({
          rows: Array.from({ length: 21 }, (_, index) => messageRow(49 - index)),
          rowCount: 21,
        });

      const result = await controller.dmMessages("conversation-1", {
        user: { id: "reader-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
      } as never, "cursor-message");

      expect(result.items).toHaveLength(20);
      expect(query.mock.calls[2][1]).toEqual(["conversation-1", "50", "cursor-message", 21]);
      expect(result.hasMore).toBe(true);
    });

    it("uses after cursors to return only later messages in ascending order", async () => {
      const { controller, query } = testController();
      query
        .mockResolvedValueOnce({ rows: [{}], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [{ id: "cursor-message", seq: "50" }], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [messageRow(51), messageRow(52), messageRow(53)], rowCount: 3 });

      const result = await controller.dmMessages("conversation-1", {
        user: { id: "reader-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
      } as never, undefined, "cursor-message", "2");

      expect(result.items.map(message => message.id)).toEqual(["message-51", "message-52"]);
      expect(query.mock.calls[2][0]).toContain("(m.seq,m.id) > ($2::bigint,$3::text)");
      expect(query.mock.calls[2][0]).toContain("ORDER BY m.seq ASC,m.id ASC");
      expect(query.mock.calls[2][1]).toEqual(["conversation-1", "50", "cursor-message", 3]);
      expect(result).toMatchObject({ nextCursor: "message-52", hasMore: true });
    });

  it("rate limits DM message reads per authenticated user", async () => {
      const { controller, query, consume } = testController();
      consume.mockResolvedValueOnce({ allowed: false, retryAfterMs: 2_000 });

      await expect(controller.dmMessages("conversation-1", {
        user: { id: "reader-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
      } as never, undefined, undefined, undefined)).rejects.toMatchObject({ status: 429, code: "rate_limited" });
      expect(query).not.toHaveBeenCalled();
    });

    it("persists a DM with a canonical sender payload and idempotency key", async () => {
      const { controller, query, transactionQuery, consume } = testController();
      query
        .mockResolvedValueOnce({ rows: [{ peer_id: "peer-1" }], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [], rowCount: 0 })
        .mockResolvedValueOnce({ rows: [{ dm_privacy: "everyone" }], rowCount: 1 });
      transactionQuery
        .mockResolvedValueOnce({ rows: [], rowCount: 0 })
        .mockResolvedValueOnce({ rows: [{ id: "message-1" }], rowCount: 1 })
        .mockResolvedValueOnce({
          rows: [{
            id: "message-1",
            conversation_id: "conversation-1",
            author_id: "sender-1",
            sender_id: "sender-1",
            body: "hello",
            content: "hello",
            client_msg_id: "client-message-1",
            created_at: new Date("2026-12-05T12:00:00.000Z"),
            username: "sender-name",
            avatar_id: null,
          }],
          rowCount: 1,
        });

      await expect(controller.sendDm("conversation-1", {
        user: { id: "sender-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
      } as never, { text: "hello", clientMsgId: "client-message-1" })).resolves.toMatchObject({
        id: "message-1",
        conversationId: "conversation-1",
        senderId: "sender-1",
        authorUsername: "sender-name",
        clientMsgId: "client-message-1",
        sender: { id: "sender-1", username: "sender-name" },
        text: "hello",
        status: "sent",
      });
      expect(consume).toHaveBeenCalledWith("dm-send-user", "sender-1", { limit: 30, windowMs: 60_000 });
      expect(consume).toHaveBeenCalledWith("dm-send-conversation", "sender-1:conversation-1", { limit: 30, windowMs: 60_000 });
      expect(transactionQuery.mock.calls[1]?.[0]).toContain("ON CONFLICT (conversation_id,client_msg_id) DO NOTHING");
      expect(transactionQuery.mock.calls[3]?.[0]).toContain("SET last_message_id=");
      expect(transactionQuery.mock.calls[3]?.[0]).toContain("hidden_at=NULL");
    });

    it("returns an existing DM for a repeated client message id without inserting again", async () => {
      const { controller, query, transactionQuery, hincrby } = testController();
      query
        .mockResolvedValueOnce({ rows: [{ peer_id: "peer-1" }], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [], rowCount: 0 })
        .mockResolvedValueOnce({ rows: [{ dm_privacy: "everyone" }], rowCount: 1 });
      transactionQuery
        .mockResolvedValueOnce({
          rows: [{ id: "message-1", author_id: "sender-1" }],
          rowCount: 1,
        })
        .mockResolvedValueOnce({
          rows: [{
            id: "message-1",
            conversation_id: "conversation-1",
            author_id: "sender-1",
            sender_id: "sender-1",
            body: "already sent",
            content: "already sent",
            client_msg_id: "client-message-1",
            created_at: new Date("2026-12-05T12:00:00.000Z"),
            username: "sender-name",
            avatar_id: null,
          }],
          rowCount: 1,
        });

      await expect(controller.sendDm("conversation-1", {
        user: { id: "sender-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
      } as never, { text: "already sent", clientMsgId: "client-message-1" })).resolves.toMatchObject({
        id: "message-1",
        clientMsgId: "client-message-1",
      });
      expect(transactionQuery.mock.calls.some(([sql]) => String(sql).startsWith("INSERT INTO dm.messages"))).toBe(false);
      expect(hincrby).not.toHaveBeenCalled();
    });

    it("returns a stable 429 before any DM insert when the conversation send cap is reached", async () => {
      const { controller, query, consume } = testController();
      query.mockResolvedValueOnce({ rows: [{ peer_id: "peer-1" }], rowCount: 1 });
      consume
        .mockResolvedValueOnce({ allowed: true, retryAfterMs: 0 })
        .mockResolvedValueOnce({ allowed: false, retryAfterMs: 3_000 });

      await expect(controller.sendDm("conversation-1", {
        user: { id: "sender-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
      } as never, { text: "hello", clientMsgId: "client-message-1" })).rejects.toMatchObject({
        status: 429,
        code: "dm_rate_limited",
        retryAfterSeconds: 3,
      });
      expect(query).toHaveBeenCalledOnce();
      expect(query.mock.calls.some(([sql]) => String(sql).startsWith("INSERT INTO dm.messages"))).toBe(false);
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

  it("creates a DM with a normalized pair key and restores a hidden conversation", async () => {
    const { controller, query, transactionQuery } = testController();
    query
      .mockResolvedValueOnce({ rows: [{ id: "peer-1" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [{ dm_privacy: "everyone" }], rowCount: 1 });
    transactionQuery
      .mockResolvedValueOnce({ rows: [{ id: "dm-existing" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 2 });

    await expect(controller.createDm({
      user: { id: "sender-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
    } as never, { username: "#Peer" })).resolves.toEqual({ conversationId: "dm-existing" });

    expect(transactionQuery.mock.calls[0]?.[0]).toContain("ON CONFLICT (pair_key) DO UPDATE");
    expect(transactionQuery.mock.calls[0]?.[0]).toContain("hidden_at=NULL");
    expect(transactionQuery.mock.calls[1]?.[1]).toEqual(["dm-existing", "sender-1", "peer-1"]);
  });

  it("returns the same pair-key conversation under concurrent starts", async () => {
    const { controller, query, transactionQuery } = testController();
    query.mockImplementation(async (...args: unknown[]) => {
      const sql = String(args[0]);
      if (sql.includes("SELECT id FROM users.profiles")) return { rows: [{ id: "peer-1" }], rowCount: 1 };
      if (sql.includes("FROM users.blocks")) return { rows: [], rowCount: 0 };
      if (sql.includes("SELECT dm_privacy")) return { rows: [{ dm_privacy: "everyone" }], rowCount: 1 };
      throw new Error(`Unexpected query: ${sql}`);
    });
    transactionQuery.mockImplementation(async (...args: unknown[]) => {
      const sql = String(args[0]);
      if (sql.includes("INSERT INTO dm.conversations")) return { rows: [{ id: "dm-pair" }], rowCount: 1 };
      return { rows: [], rowCount: 2 };
    });
    const request = {
      user: { id: "sender-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
    } as never;

    await expect(Promise.all([
      controller.createDm(request, { username: "peer" }),
      controller.createDm(request, { username: "peer" }),
    ])).resolves.toEqual([{ conversationId: "dm-pair" }, { conversationId: "dm-pair" }]);
    expect(transactionQuery.mock.calls.filter(([sql]) => String(sql).includes("ON CONFLICT (pair_key) DO UPDATE"))).toHaveLength(2);
  });

  it("rejects self, missing, and blocked DM targets before creating a conversation", async () => {
    const self = testController();
    self.query.mockResolvedValueOnce({ rows: [{ id: "sender-1" }], rowCount: 1 });
    await expect(self.controller.createDm({
      user: { id: "sender-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
    } as never, { username: "sender" })).rejects.toMatchObject({ status: 422, code: "cannot_message_self" });
    expect(self.transactionQuery).not.toHaveBeenCalled();

    const missing = testController();
    missing.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    await expect(missing.controller.createDm({
      user: { id: "sender-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
    } as never, { username: "missing" })).rejects.toMatchObject({ status: 404, code: "not_found" });

    const blocked = testController();
    blocked.query
      .mockResolvedValueOnce({ rows: [{ id: "peer-1" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ blocked: true }], rowCount: 1 });
    await expect(blocked.controller.createDm({
      user: { id: "sender-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
    } as never, { username: "peer" })).rejects.toMatchObject({ status: 403, code: "dm_blocked" });
    expect(blocked.query).toHaveBeenCalledTimes(2);
    expect(blocked.transactionQuery).not.toHaveBeenCalled();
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

  it("hides empty conversations from the list and unread counts", async () => {
    const { controller, query } = testController();

    await controller.dmList({
      user: { id: "reader-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
    } as never);
    await controller.unreadSummary({
      user: { id: "reader-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
    } as never);

    expect(query.mock.calls[0]?.[0]).toContain("c.last_message_id IS NOT NULL");
    expect(query.mock.calls[2]?.[0]).toContain("conversation.last_message_id IS NOT NULL");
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
