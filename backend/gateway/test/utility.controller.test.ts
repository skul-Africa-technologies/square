import { describe, expect, it, vi } from "vitest";
import type { BackendConfig, DatabaseService, RedisRateLimiter, RedisService } from "@square/kernel";
import { UtilityController } from "../src/utility.controller";
import { PresenceService } from "../src/presence.service";

function utilityController(rows: Record<string, unknown>[], options: { presence?: boolean; events?: boolean } = {}) {
  const query = vi.fn(async (..._args: unknown[]) => ({ rows, rowCount: rows.length }));
  const redisClient = {
    get: vi.fn(async () => null),
    set: vi.fn(async () => "OK"),
    del: vi.fn(async () => 1),
    zremrangebyscore: vi.fn(async () => 0),
    zcard: vi.fn(async () => 0),
  };
  const limiter = {
    consume: vi.fn(async () => ({ allowed: true, limit: 60, remaining: 59, retryAfterMs: 0 })),
  } as unknown as RedisRateLimiter;
  const ranks = { load: vi.fn(async (ids: string[]) => new Map(ids.map((id) => [id, "nobis"]))) };
  const presence = options.presence === false ? undefined : new PresenceService(
    { pool: { query } } as unknown as DatabaseService,
    {
      client: redisClient,
    } as unknown as RedisService,
  );
  const controller = new UtilityController(
    { pool: { query } } as unknown as DatabaseService,
    { client: redisClient } as unknown as RedisService,
    limiter,
    { EVENTS_ENABLED: options.events ?? false, NEW_FROM_SCHOOL_FILL_FROM_ALL: true } as BackendConfig,
    ranks as never,
    presence,
  );
  return { controller, query, limiter, rankLoad: ranks.load };
}

describe("UtilityController privacy filters", () => {
  it("requires authentication for the SSE stream", async () => {
    const { controller } = utilityController([]);

    await expect(controller.stream({ user: undefined } as never, {} as never)).rejects.toMatchObject({
      status: 401,
      code: "unauthenticated",
    });
  });

  it("returns empty search suggestions and discovery sections for a new member", async () => {
    const { controller } = utilityController([]);
    const request = { user: { id: "new-user" } } as never;

    await expect(controller.search(request, "")).resolves.toEqual({
      items: [],
      nextCursor: null,
      hasMore: false,
    });
    await expect(controller.searchSuggested(request)).resolves.toEqual({
      people: [],
      communities: [],
    });
    await expect(controller.discover(request)).resolves.toEqual({
      sections: [
        { id: "birthdays", items: [] },
        { id: "peopleYouMayKnow", items: [] },
      ],
    });
  });

  it("limits birthday discovery to today's opted-in users and excludes either-direction blocks", async () => {
    const { controller, query } = utilityController([{
      id: "member-2",
      username: "member-two",
      avatar_url: null,
      display_name: "Member Two",
    }]);

    const result = await controller.discover({
      user: { id: "viewer-1" },
    } as never);
    expect(result.sections[0]).toMatchObject({
      id: "birthdays",
      items: [{ id: "member-2", rank: "nobis" }],
    });
    expect(query.mock.calls[0][0]).toContain("birthday_opt_in=true");
    expect(query.mock.calls[0][0]).toContain("birthday_md=to_char");
    expect(query.mock.calls[0][0]).toContain("profile.discoverable=true");
    expect(query.mock.calls[0][0]).toContain("users.blocks");
    expect(query.mock.calls[0][1]).toEqual(["viewer-1"]);
  });

  it("does not return presence for users blocked by or blocking the viewer", async () => {
    const { controller, query } = utilityController([{ id: "member-2", appear_offline: true }]);

    await expect(controller.presence({
      user: { id: "viewer-1" },
    } as never, "member-2")).resolves.toEqual({ "member-2": "offline" });
    expect(query.mock.calls[0][0]).toContain("lower(username)=ANY($2::text[])");
    expect(query.mock.calls[0][1]).toEqual([["member-2"], ["member-2"]]);
    expect(query.mock.calls[1][0]).toContain("block.blocker_id=$2 AND block.blocked_id=profile.id");
    expect(query.mock.calls[1][0]).toContain("block.blocker_id=profile.id AND block.blocked_id=$2");
    expect(query.mock.calls[1][1]).toEqual([["member-2"], "viewer-1"]);
  });

  it("filters undiscoverable and blocked profiles from search results", async () => {
    const { controller, query } = utilityController([]);

    await controller.search({ user: { id: "viewer-1" } } as never, "member", "people");

    expect(query.mock.calls[0]?.[0]).toContain("profile.discoverable=true");
    expect(query.mock.calls[0]?.[0]).toContain("users.blocks");
    expect(query.mock.calls[0]?.[0]).toContain("account.status='active'");
    expect(query.mock.calls[0]?.[1]).toEqual(["member%", "viewer-1", null, null, 4]);
  });

  it("does not query people for a search term shorter than two characters", async () => {
    const { controller, query } = utilityController([]);

    await expect(controller.search({ user: { id: "viewer-1" } } as never, "a", "people")).resolves.toEqual({
      items: [],
      nextCursor: null,
      hasMore: false,
    });
    expect(query).not.toHaveBeenCalled();
  });

  it("caps search pages at 20 even when 5,000 profiles match", async () => {
    const matches = Array.from({ length: 5_000 }, (_, index) => ({
      id: `user-${index}`,
      username: `member-${index}`,
      school_name: null,
      avatar_id: null,
    }));
    const { controller, query, rankLoad } = utilityController(matches, { presence: false });

    const page = await controller.search({ user: { id: "viewer-1" } } as never, "mem", "people", "5000");

    expect(page.items).toHaveLength(20);
    expect(page.hasMore).toBe(true);
    expect(page.nextCursor).toBeTruthy();
    expect(query.mock.calls[0]?.[1]).toEqual(["mem%", "viewer-1", null, null, 21]);
    expect(rankLoad).toHaveBeenCalledWith(matches.slice(0, 20).map((row) => row.id));
  });

  it("uses the supplied keyset cursor without OFFSET", async () => {
    const { controller, query } = utilityController([], { presence: false });
    const cursor = Buffer.from(JSON.stringify({ key: "member", id: "member-2" })).toString("base64url");

    await controller.search({ user: { id: "viewer-1" } } as never, "mem", "people", "10", cursor);

    expect(query.mock.calls[0]?.[0]).toContain("(lower(profile.username),profile.id)>($3::text,$4::text)");
    expect(query.mock.calls[0]?.[0]).not.toMatch(/\bOFFSET\b/i);
    expect(query.mock.calls[0]?.[1]).toEqual(["mem%", "viewer-1", "member", "member-2", 11]);
  });

  it("does not query the events table while events are disabled", async () => {
    const { controller, query } = utilityController([]);

    await expect(controller.upcomingEvents({ user: { id: "viewer-1" } } as never)).resolves.toEqual({ items: [] });
    expect(query).not.toHaveBeenCalled();
  });

  it("returns only upcoming events visible to the requesting member", async () => {
    const { controller, query } = utilityController([{
      id: "event-1",
      title: "Meetup",
      community_name: "Community",
      community_slug: "community",
      starts_at: new Date("2026-06-01T10:00:00.000Z"),
      place: "Hall",
    }], { events: true });

    await expect(controller.upcomingEvents({ user: { id: "viewer-1" } } as never)).resolves.toMatchObject({
      items: [{ id: "event-1", title: "Meetup", communitySlug: "community" }],
    });
    expect(query.mock.calls[0]?.[0]).toContain("event.starts_at>now()");
    expect(query.mock.calls[0]?.[0]).toContain("membership.role=ANY(asset.can_read_roles)");
    expect(query.mock.calls[0]?.[1]).toEqual(["viewer-1", 3]);
  });

  it("loads new school members with recent, block, existing-DM and fill filters", async () => {
    const { controller, query } = utilityController([], { presence: false });
    query
      .mockResolvedValueOnce({ rows: [{ school_id: "school-1" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });

    await expect(controller.newFromSchool({ user: { id: "viewer-1" } } as never)).resolves.toMatchObject({
      items: [],
      hasMore: false,
    });
    const sql = query.mock.calls[1]?.[0] as string;
    expect(sql).toContain("profile.joined_at>=now()-interval '14 days'");
    expect(sql).toContain("users.blocks");
    expect(sql).toContain("JOIN dm.messages message");
    expect(sql).toContain("profile.school_id=$2");
    expect(query.mock.calls[1]?.[1]).toEqual(["viewer-1", "school-1", null, null, null, true, 9]);
  });

  it("applies the same discoverability and block filters to suggested people", async () => {
    const { controller, query } = utilityController([]);

    await controller.searchSuggested({ user: { id: "viewer-1" } } as never);

    expect(query.mock.calls[0]?.[0]).toContain("profile.discoverable=true");
    expect(query.mock.calls[0]?.[0]).toContain("users.blocks");
    expect(query.mock.calls[0]?.[1]).toEqual(["viewer-1", 3]);
  });

  it("normalizes omitted discover interest arrays before returning people", async () => {
    const { controller, query } = utilityController([], { presence: false });
    query
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({
        rows: [{ id: "member-2", username: "member-two", avatar_id: null, school_name: null }],
        rowCount: 1,
      });

    const result = await controller.discover({ user: { id: "viewer-1" } } as never);

    expect(result.sections[1]).toMatchObject({
      id: "peopleYouMayKnow",
      items: [{
        id: "member-2",
        sharedCommunities: 0,
        sharedInterests: [],
        interests: [],
        canMessage: true,
      }],
    });
  });

  it("logs sanitized client error reports with route, stack, and build ID", async () => {
    const { controller, limiter } = utilityController([]);
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      await expect(controller.clientError({
        ip: "203.0.113.5",
        id: "request-1",
      } as never, {
        message: "Failed for person@example.com at https://example.test/a?token=secret",
        route: "/dm/private-conversation?token=secret",
        buildId: "1.0.0+build",
        stack: "Error: person@example.com\n at https://example.test/a?token=secret",
        userAgent: "Test browser",
      })).resolves.toEqual({ ok: true });

      expect(vi.mocked(limiter.consume)).toHaveBeenCalledWith(
        "client-error",
        expect.any(String),
        { limit: 10, windowMs: 60_000 },
      );
      const logged = JSON.parse(String(warning.mock.calls[0]?.[1])) as Record<string, string>;
      expect(logged).toMatchObject({
        message: "Failed for [email] at [url]",
        route: "/dm/:id",
        buildId: "1.0.0+build",
        stack: "Error: [email]\n at [url]",
        userAgent: "Test browser",
        requestId: "request-1",
      });
      expect(JSON.stringify(logged)).not.toContain("secret");
    } finally {
      warning.mockRestore();
    }
  });

  it("rejects client error reports larger than 8 KB", async () => {
    const { controller } = utilityController([]);
    await expect(controller.clientError({ ip: "203.0.113.5" } as never, {
      message: "Error",
      route: "/home",
      buildId: "1.0.0",
      stack: "\u0800".repeat(8_000),
      userAgent: "Test browser",
    })).rejects.toMatchObject({ status: 413, code: "request_too_large" });
  });
});
