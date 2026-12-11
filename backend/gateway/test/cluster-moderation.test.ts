import { describe, expect, it, vi } from "vitest";
import type { DatabaseService, RedisRateLimiter, RedisService } from "@square/kernel";
import { ClusterModerationController } from "../src/cluster-moderation.controller";
import { ClusterModerationService, cleanText } from "../src/cluster-moderation.service";
import type { ClusterGovernanceService } from "../src/cluster-governance.service";

const governanceStub = {
  recordReportViolation: vi.fn(),
  resolveReportViolations: vi.fn(),
  invalidateRules: vi.fn(),
} as unknown as ClusterGovernanceService;

const request = {
  user: { id: "member-1", sessionId: "session-1", trustLevel: 1, sessionVersion: 1 },
} as never;

function makeService(cached: string | null = "none") {
  const query = vi.fn(async () => ({ rows: [], rowCount: 0 }));
  const client = {
    get: vi.fn(async () => cached),
    set: vi.fn(async () => "OK"),
    del: vi.fn(async () => 1),
  };
  const service = new ClusterModerationService(
    { pool: { query } } as unknown as DatabaseService,
    { client } as unknown as RedisService,
  );
  return { service, query, client };
}

function makeController(options: {
  allowed?: boolean;
  membershipRow?: Record<string, unknown> | null;
  queryRows?: Array<Record<string, unknown>>;
} = {}) {
  const query = vi.fn(async () => ({ rows: options.queryRows ?? [], rowCount: options.queryRows?.length ?? 0 }));
  if (options.membershipRow !== undefined) {
    query.mockResolvedValueOnce({ rows: options.membershipRow ? [options.membershipRow] : [], rowCount: options.membershipRow ? 1 : 0 });
  }
  const database = {
    pool: { query },
    transaction: vi.fn(async (work: (client: unknown) => Promise<unknown>) =>
      work({ query: vi.fn(async () => ({ rows: [], rowCount: 0 })) }),
    ),
  } as unknown as DatabaseService;
  const limiter = {
    consume: vi.fn(async () => ({
      allowed: options.allowed ?? true,
      limit: 10,
      remaining: 10,
      retryAfterMs: 60_000,
    })),
  } as unknown as RedisRateLimiter;
  const moderation = {
    assertCanInteract: vi.fn(),
    audit: vi.fn(),
    notify: vi.fn(),
    invalidateRestriction: vi.fn(),
    restrictionFor: vi.fn(async () => null),
  } as unknown as ClusterModerationService;
  return { controller: new ClusterModerationController(database, moderation, governanceStub, limiter), query, limiter, moderation };
}

describe("ClusterModerationService", () => {
  it("uses the cached restriction without a database read", async () => {
    const cached = JSON.stringify({ restriction: "timeout", expiresAt: "2030-01-01T00:00:00.000Z", reason: "spam", actionId: "a1" });
    const { service, query } = makeService(cached);

    await expect(service.restrictionFor("c1", "u1")).resolves.toMatchObject({ restriction: "timeout" });
    expect(query).not.toHaveBeenCalled();
  });

  it("returns MEMBER_RESTRICTED with the expiry for a restricted member", async () => {
    const { service } = makeService(JSON.stringify({
      restriction: "timeout",
      expiresAt: "2030-01-01T00:00:00.000Z",
      reason: "spam",
      actionId: "a1",
    }));

    await expect(service.assertCanInteract("c1", "u1")).rejects.toMatchObject({
      status: 403,
      code: "MEMBER_RESTRICTED",
      details: { restriction: "timeout", expiresAt: "2030-01-01T00:00:00.000Z" },
    });
  });

  it("clears the cache on change", async () => {
    const { service, client } = makeService();
    await service.invalidateRestriction("c1", "u1");
    expect(client.del).toHaveBeenCalledWith("clustermod:restriction:c1:u1");
  });

  it("strips control characters from user text", () => {
    expect(cleanText("  hello\u0000 world \n", 20)).toBe("hello world");
  });
});

describe("ClusterModerationController", () => {
  it("rate-limits report creation before storing anything", async () => {
    const { controller, query, limiter } = makeController({
      allowed: false,
      membershipRow: { id: "c1", role: "member", rules_required: false, rules_version: 0 },
    });

    await expect(controller.createReport("club", request, {
      targetKind: "user",
      targetId: "u2",
      reason: "spam",
    })).rejects.toMatchObject({ status: 429, code: "rate_limited" });

    expect(limiter.consume).toHaveBeenCalledWith("cluster-report:c1", "member-1", {
      limit: 10,
      windowMs: 3_600_000,
    });
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("does not expose the report queue to a member", async () => {
    const { controller } = makeController({
      membershipRow: { id: "c1", role: "member", rules_required: false, rules_version: 0 },
    });

    await expect(controller.listReports("club", request)).rejects.toMatchObject({
      status: 403,
      code: "community_forbidden",
    });
  });

  it("does not allow an admin to act on another admin", async () => {
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [{ id: "c1", role: "admin", rules_required: false, rules_version: 0 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ id: "r1", community_id: "c1", status: "pending", reported_user_id: "admin-2", target_kind: "user", target_id: "admin-2", is_platform_escalation: false, visible_to_owner_only: false }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ role: "admin" }], rowCount: 1 });
    const database = {
      pool: { query },
      transaction: vi.fn(async (work: (client: unknown) => Promise<unknown>) => work({ query })),
    } as unknown as DatabaseService;
    const controller = new ClusterModerationController(
      database,
      { audit: vi.fn(), notify: vi.fn(), invalidateRestriction: vi.fn() } as unknown as ClusterModerationService,
      governanceStub,
      { consume: vi.fn() } as unknown as RedisRateLimiter,
    );

    await expect(controller.actOnReport("club", "r1", request, { action: "warn", reason: "Be kind" }))
      .rejects.toMatchObject({ status: 403, code: "community_forbidden" });
  });

  it("rejects acceptance of an older rules version", async () => {
    const { controller } = makeController({
      membershipRow: { id: "c1", role: "member", rules_required: true, rules_version: 4 },
    });

    await expect(controller.agreeToRules("club", request, { version: 3 })).rejects.toMatchObject({
      status: 409,
      code: "rules_version_changed",
    });
  });
});
