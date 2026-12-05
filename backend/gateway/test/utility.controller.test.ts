import { describe, expect, it, vi } from "vitest";
import type { BackendConfig, DatabaseService, RedisRateLimiter, RedisService } from "@square/kernel";
import { UtilityController } from "../src/utility.controller";
import { PresenceService } from "../src/presence.service";

function utilityController(rows: Record<string, unknown>[]) {
  const query = vi.fn(async (..._args: unknown[]) => ({ rows, rowCount: rows.length }));
  const limiter = {
    consume: vi.fn(async () => ({ allowed: true, limit: 60, remaining: 59, retryAfterMs: 0 })),
  } as unknown as RedisRateLimiter;
  const ranks = { load: vi.fn(async (ids: string[]) => new Map(ids.map((id) => [id, "nobis"]))) };
  const presence = new PresenceService(
    { pool: { query } } as unknown as DatabaseService,
    {
      client: {
        zremrangebyscore: vi.fn(async () => 0),
        zcard: vi.fn(async () => 0),
        get: vi.fn(async () => null),
      },
    } as unknown as RedisService,
  );
  const controller = new UtilityController(
    { pool: { query } } as unknown as DatabaseService,
    {} as RedisService,
    limiter,
    {} as BackendConfig,
    ranks as never,
    presence,
  );
  return { controller, query, limiter };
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
      people: [],
      dms: [],
      communities: [],
    });
    await expect(controller.searchSuggested(request)).resolves.toEqual({
      people: [],
      communities: [],
    });
    await expect(controller.discover(request)).resolves.toEqual({
      sections: [{ id: "birthdays", items: [] }],
    });
  });

  it("limits birthday discovery to today's opted-in users and excludes either-direction blocks", async () => {
    const { controller, query } = utilityController([{
      id: "member-2",
      username: "member-two",
      avatar_url: null,
      display_name: "Member Two",
    }]);

    await expect(controller.discover({
      user: { id: "viewer-1" },
    } as never)).resolves.toMatchObject({
      sections: [{ id: "birthdays", items: [{ id: "member-2", rank: "nobis" }] }],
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

    await controller.search({ user: { id: "viewer-1" } } as never, "member");

    expect(query.mock.calls[0]?.[0]).toContain("profile.discoverable=true");
    expect(query.mock.calls[0]?.[0]).toContain("users.blocks");
    expect(query.mock.calls[1]?.[0]).toContain("WHERE deleted_at IS NULL AND is_public=true");
  });

  it("applies the same discoverability and block filters to suggested people", async () => {
    const { controller, query } = utilityController([]);

    await controller.searchSuggested({ user: { id: "viewer-1" } } as never);

    expect(query.mock.calls[0]?.[0]).toContain("profile.discoverable=true");
    expect(query.mock.calls[0]?.[0]).toContain("users.blocks");
    expect(query.mock.calls[0]?.[1]).toEqual(["viewer-1"]);
  });
});
