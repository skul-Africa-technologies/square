import { describe, expect, it, vi } from "vitest";
import type { AuthenticatedUser, DatabaseService, RedisRateLimiter } from "@square/kernel";
import { ReactionsService } from "../src/reactions.service";

const user: AuthenticatedUser = {
  id: "user-1",
  sessionId: "session-1",
  trustLevel: 1,
  sessionVersion: 1,
};

function serviceWithQuery(handler: (sql: string, values?: unknown[]) => unknown) {
  const queries: string[] = [];
  const client = {
    query: vi.fn(async (sql: string, values?: unknown[]) => {
      queries.push(sql);
      return handler(sql, values) ?? { rows: [], rowCount: 0 };
    }),
  };
  const database = {
    transaction: (work: (transactionClient: typeof client) => Promise<unknown>) => work(client),
    pool: {
      query: vi.fn(async (sql: string, values?: unknown[]) => {
        queries.push(sql);
        return handler(sql, values) ?? { rows: [], rowCount: 0 };
      }),
    },
  };
  const limiter = { consume: vi.fn().mockResolvedValue({ allowed: true }) };
  return {
    service: new ReactionsService(database as unknown as DatabaseService, limiter as unknown as RedisRateLimiter),
    queries,
    client,
  };
}

function assetContext(deletedAt: Date | null = null) {
  return {
    asset_id: "asset-1",
    community_id: "community-1",
    deleted_at: deletedAt,
    is_public: true,
    can_read_roles: ["owner", "admin", "member"],
    can_post_roles: ["owner", "admin", "member"],
    role: "member",
  };
}

const baseHandler = (mine: string | null, distinct = 0) => (sql: string) => {
  if (sql.includes("FROM chat.messages message")) return { rows: [assetContext()], rowCount: 1 };
  if (sql.startsWith("SELECT emoji FROM chat.reactions WHERE")) {
    return mine ? { rows: [{ emoji: mine }], rowCount: 1 } : { rows: [], rowCount: 0 };
  }
  if (sql.includes("SELECT 1 FROM chat.reaction_counts WHERE")) return { rows: [], rowCount: 0 };
  if (sql.includes("count(*)::text AS count FROM chat.reaction_counts")) return { rows: [{ count: String(distinct) }], rowCount: 1 };
  if (sql.includes("SELECT emoji, count FROM chat.reaction_counts")) return { rows: [], rowCount: 0 };
  return undefined;
};

describe("ReactionsService.setMyReaction", () => {
  it("rejects emoji outside the RGI allowlist before accessing dependencies", async () => {
    const { service, queries, client } = serviceWithQuery(() => undefined);
    await expect(service.setMyReaction("asset", "message-1", "not an emoji", user)).rejects.toMatchObject({
      status: 400,
      code: "emoji_not_allowed",
    });
    expect(queries).toHaveLength(0);
    expect(client.query).not.toHaveBeenCalled();
  });

  it("rejects a tombstoned message before mutating reaction rows", async () => {
    const { service, queries } = serviceWithQuery(sql => {
      if (sql.includes("FROM chat.messages message")) return { rows: [assetContext(new Date())], rowCount: 1 };
      return undefined;
    });
    await expect(service.setMyReaction("asset", "message-1", "👍", user)).rejects.toMatchObject({
      status: 404,
      code: "not_found",
    });
    expect(queries.some(sql => sql.includes("INSERT INTO chat.reactions"))).toBe(false);
  });

  it("rejects blocked DM participants", async () => {
    const { service, queries } = serviceWithQuery(sql => {
      if (sql.includes("FROM dm.messages message")) return { rows: [{ conversation_id: "dm-1", deleted_at: null }], rowCount: 1 };
      if (sql.includes("FROM dm.participants peer")) return { rows: [{ participant: true, blocked: true, participant_count: "2" }], rowCount: 1 };
      return undefined;
    });
    await expect(service.setMyReaction("dm", "message-1", "👍", user)).rejects.toMatchObject({
      status: 403,
      code: "dm_blocked",
    });
    expect(queries.some(sql => sql.includes("INSERT INTO dm.reactions"))).toBe(false);
  });

  it("is idempotent when the same emoji is already set", async () => {
    const { service, queries } = serviceWithQuery(baseHandler("👍"));
    await expect(service.setMyReaction("asset", "message-1", "👍", user)).resolves.toEqual([]);
    expect(queries.some(sql => sql.includes("INSERT INTO chat.reactions"))).toBe(false);
    expect(queries.some(sql => sql.startsWith("DELETE FROM chat.reactions"))).toBe(false);
  });

  it("moves a reaction atomically (upsert + decrement old + increment new)", async () => {
    const { service, queries } = serviceWithQuery(baseHandler("👍"));
    await service.setMyReaction("asset", "message-1", "🔥", user);
    expect(queries.some(sql => sql.includes("ON CONFLICT (message_id, user_id) DO UPDATE"))).toBe(true);
    expect(queries.some(sql => sql.includes("UPDATE chat.reaction_counts") && sql.includes("count - 1"))).toBe(true);
    expect(queries.some(sql => sql.includes("INSERT INTO chat.reaction_counts"))).toBe(true);
  });

  it("rejects a new 21st distinct emoji", async () => {
    const { service } = serviceWithQuery(baseHandler(null, 20));
    await expect(service.setMyReaction("asset", "message-1", "🔥", user)).rejects.toMatchObject({
      status: 409,
      code: "reaction_limit_reached",
    });
  });

  it("is idempotent when removing with no existing reaction", async () => {
    const { service, queries } = serviceWithQuery(baseHandler(null));
    await expect(service.setMyReaction("asset", "message-1", null, user)).resolves.toEqual([]);
    expect(queries.some(sql => sql.startsWith("DELETE FROM chat.reactions"))).toBe(false);
  });

  it("hydrates a message page with two indexed lookups and preserves count order", async () => {
    const { service, queries } = serviceWithQuery(sql => {
      if (sql.includes("FROM chat.reaction_counts")) {
        return {
          rows: [
            { message_id: "m1", emoji: "👍", count: 4 },
            { message_id: "m1", emoji: "🔥", count: 2 },
          ],
          rowCount: 2,
        };
      }
      if (sql.includes("FROM chat.reactions")) return { rows: [{ message_id: "m1", emoji: "🔥" }], rowCount: 1 };
      return undefined;
    });
    const result = await service.hydrateMessageReactions("asset", ["m1", "m2"], user.id);
    expect(result.get("m1")).toEqual([
      { emoji: "👍", count: 4, me: false },
      { emoji: "🔥", count: 2, me: true },
    ]);
    expect(result.get("m2")).toEqual([]);
    expect(queries).toHaveLength(2);
    expect(queries.every(sql => !/GROUP BY/i.test(sql))).toBe(true);
  });
});