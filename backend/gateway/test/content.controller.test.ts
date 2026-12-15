import { describe, expect, it, vi } from "vitest";
import type { DatabaseService, RedisRateLimiter } from "@square/kernel";
import { ContentController } from "../src/content.controller";

function controller(rateLimitAllowed = true) {
  const database = {
    pool: {
      query: vi.fn(async () => ({ rows: [], rowCount: 0 })),
    },
  } as unknown as DatabaseService;
  const limiter = {
    consume: vi.fn(async () => ({
      allowed: rateLimitAllowed,
      limit: 20,
      remaining: rateLimitAllowed ? 19 : 0,
      retryAfterMs: rateLimitAllowed ? 0 : 10_000,
    })),
  } as unknown as RedisRateLimiter;
  return new ContentController(database, { load: vi.fn() } as never, limiter);
}

describe("ContentController", () => {
  it("returns an empty event page for an accessible asset with no events", async () => {
    const query = vi.fn()
      .mockResolvedValueOnce({
        rows: [{ role: "member", can_read: true, can_post: false, can_pin: false, can_member: true }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const database = { pool: { query } } as unknown as DatabaseService;
    const limiter = {
      consume: vi.fn(async () => ({ allowed: true, limit: 20, remaining: 19, retryAfterMs: 0 })),
    } as unknown as RedisRateLimiter;
    const controller = new ContentController(database, { load: vi.fn() } as never, limiter);

    await expect(controller.listEvents("asset-1", {
      user: { id: "new-user" },
    } as never)).resolves.toEqual({
      items: [],
      page: { next: null, prev: null },
    });
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("rejects posts with no body", async () => {
    await expect(controller().createPost("asset-1", {
      user: { id: "user-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
    } as never, { body: " " })).rejects.toMatchObject({
      status: 400,
      code: "validation_failed",
    });
  });

  it("does not create posts when the user has no access to the asset", async () => {
    await expect(controller().createPost("asset-1", {
      user: { id: "user-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
    } as never, { body: "A valid post" })).rejects.toMatchObject({
      status: 404,
      code: "not_found",
    });
  });

  it("applies the post creation limit and reports retry timing before database work", async () => {
    await expect(controller(false).createPost("asset-1", {
      user: { id: "user-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
    } as never, { body: "A valid post" })).rejects.toMatchObject({
      status: 429,
      code: "rate_limited",
      retryAfterSeconds: 10,
    });
  });

  it("returns saved tag ids on cards and plain posts in the list", async () => {
    const accessRow = { role: "owner", can_read: true, can_post: true, can_pin: false, can_member: true };
    const communityRow = { name: "Card Room", allow_member_cards: true, allow_member_all: true, can_post_roles: ["owner"], hidden_from_members: false, role: "owner" };
    const postRows = (kindCard: boolean, ids: string[]) => [{
      id: "post-1", asset_id: "asset-1", author_id: "owner-1", title: "Hi @tagged-peer",
      body: "Hi @tagged-peer", pinned: false, moderator_hidden: false,
      card_kind: kindCard ? "card" : "message", card_tone: "blue",
      card_title: "Hi @tagged-peer", card_body: "Hi @tagged-peer",
      mentions_all: false, author_username: "owner-1", author_avatar_id: null,
      mentioned_user_ids: ids, created_at: new Date().toISOString(),
    }];
    const run = async (kindCard: boolean, ids: string[]) => {
      const query = vi.fn()
        .mockResolvedValueOnce({ rows: [accessRow], rowCount: 1 })
        .mockResolvedValueOnce({ rows: postRows(kindCard, ids), rowCount: 1 })
        .mockResolvedValueOnce({ rows: [], rowCount: 0 })
        .mockResolvedValueOnce({ rows: [{ n: "1" }], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [], rowCount: 0 });
      const database = { pool: { query } } as unknown as DatabaseService;
      const controller = new ContentController(database, { load: vi.fn(async () => new Map()) } as never);
      const result = await controller.listPosts("asset-1", {
        user: { id: "owner-1" },
      } as never);
      const listSql = String(query.mock.calls[1]?.[0]);
      return { item: result.items[0], listSql };
    };

    const card = await run(true, ["tagged-peer"]);
    expect(card.item).toMatchObject({ id: "post-1", kind: "card", mentionedUserIds: ["tagged-peer"] });
    expect(card.item).not.toHaveProperty("mentioned_user_ids");
    expect(card.listSql).toContain("chat.mentions");
    expect(card.listSql).toContain("mentioned_user_ids");

    const plain = await run(false, ["tagged-peer"]);
    expect(plain.item).toMatchObject({ id: "post-1", kind: "message", mentionedUserIds: ["tagged-peer"] });

    const none = await run(true, []);
    expect(none.item).toMatchObject({ id: "post-1", kind: "card", mentionedUserIds: [] });
  });

  it("accepts the frontend's proof-less task completion request", async () => {
    await expect(controller().completeTask("task-1", {
      user: { id: "user-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
    } as never, undefined)).rejects.toMatchObject({
      status: 404,
      code: "not_found",
    });
  });

  it("rejects events without title or start time", async () => {
    await expect(controller().createEvent("asset-1", {
      user: { id: "user-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
    } as never, { title: "Demo" })).rejects.toMatchObject({
      status: 400,
      code: "validation_failed",
    });
  });

  it("rejects unsupported RSVP states", async () => {
    await expect(controller().rsvp("event-1", {
      user: { id: "user-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
    } as never, { state: "maybe" })).rejects.toMatchObject({
      status: 400,
      code: "validation_failed",
    });
  });
});
