import { describe, expect, it, vi } from "vitest";
import type { DatabaseService, RedisService } from "@square/kernel";
import type { ClusterModerationService } from "../src/cluster-moderation.service";
import {
  ClusterGovernanceService,
  countMentions,
  extractHosts,
  hostMatches,
  normaliseHost,
  parseLadderSteps,
  platformBlockedHosts,
} from "../src/cluster-governance.service";

function makeRedis(overrides: Partial<Record<string, unknown>> = {}) {
  const client = {
    get: vi.fn(async (): Promise<string | null> => null),
    set: vi.fn(async () => "OK"),
    del: vi.fn(async () => 1),
    zadd: vi.fn(async () => 1),
    zremrangebyscore: vi.fn(async () => 0),
    expire: vi.fn(async () => 1),
    zcard: vi.fn(async () => 1),
    incr: vi.fn(async () => 1),
    ...overrides,
  };
  return { client };
}

function makeService(options: {
  rules?: unknown[];
  query?: ReturnType<typeof vi.fn>;
  redis?: ReturnType<typeof makeRedis>;
} = {}) {
  const query = options.query ?? vi.fn(async () => ({ rows: [], rowCount: 0 }));
  const redis = options.redis ?? makeRedis();
  const database = {
    pool: { query },
    transaction: vi.fn(async (work: (client: unknown) => Promise<unknown>) => work({ query })),
  } as unknown as DatabaseService;
  const moderation = {
    audit: vi.fn(),
    notify: vi.fn(),
    invalidateRestriction: vi.fn(),
  } as unknown as ClusterModerationService;
  const service = new ClusterGovernanceService(database, redis as unknown as RedisService, moderation);
  if (options.rules) {
    redis.client.get = vi.fn(async () => JSON.stringify(options.rules));
  }
  return { service, query, redis, moderation };
}

describe("ClusterGovernanceService checks", () => {
  it("extracts only hosts from links and runs on bare domains", () => {
    expect(extractHosts("see https://Spam.Example/path?token=1 and www.ok.example and not-an-email@x.example")).toEqual(
      expect.arrayContaining(["spam.example", "www.ok.example"]),
    );
    expect(extractHosts("hello there")).toEqual([]);
  });

  it("matches subdomains but not lookalike hosts", () => {
    expect(hostMatches("a.b.example.com", "example.com")).toBe(true);
    expect(hostMatches("example.com", "example.com")).toBe(true);
    expect(hostMatches("notexample.com", "example.com")).toBe(false);
    expect(normaliseHost("https://x")).toBeNull();
  });

  it("counts mentions", () => {
    expect(countMentions("@a and @b, email@c")).toBe(2);
  });

  it("always blocks platform blocklisted links", () => {
    const { service } = makeService();
    expect(service.platformBlock("go to https://phishing.test/login")).toMatchObject({
      code: "MESSAGE_BLOCKED_PLATFORM",
    });
    expect(platformBlockedHosts()).toContain("malware.test");
    expect(service.platformBlock("hello")).toBeNull();
  });

  it("exempts the owner and admin from automatic checks", async () => {
    const { service, redis } = makeService({
      rules: [{ id: "r1", title: "No links", severity: "low", type: "links", config: { mode: "no_links" }, mode: "block" }],
    });
    await expect(service.precheck({
      communityId: "c1",
      userId: "u1",
      role: "owner",
      assetId: "a1",
      messageId: "m1",
      messageKind: "chat",
      text: "https://example.com",
    })).resolves.toEqual({ blocked: null, findings: [] });
    expect(redis.client.get).not.toHaveBeenCalled();
  });

  it("fails open when Redis is unavailable", async () => {
    const failing = makeRedis({ get: vi.fn(async () => { throw new Error("down"); }) });
    const { service } = makeService({
      redis: failing,
      query: vi.fn(async () => { throw new Error("db down"); }),
    });
    await expect(service.precheck({
      communityId: "c1",
      userId: "u1",
      role: "member",
      assetId: "a1",
      messageId: "m1",
      messageKind: "chat",
      text: "hello",
    })).resolves.toEqual({ blocked: null, findings: [] });
  });

  it("blocks links when the rule mode is block", async () => {
    const { service } = makeService({
      rules: [{ id: "r1", title: "No links", severity: "low", type: "links", config: { mode: "no_links" }, mode: "block" }],
    });
    const result = await service.precheck({
      communityId: "c1",
      userId: "u1",
      role: "member",
      assetId: "a1",
      messageId: "m1",
      messageKind: "chat",
      text: "https://example.com",
    });
    expect(result.blocked).toMatchObject({ ruleId: "r1", code: "MESSAGE_BLOCKED_BY_RULE" });
  });

  it("flags over-limit mentions without blocking", async () => {
    const { service } = makeService({
      rules: [{ id: "r1", title: "Few mentions", severity: "medium", type: "mentions", config: { max: 3 }, mode: "flag" }],
    });
    const result = await service.precheck({
      communityId: "c1",
      userId: "u1",
      role: "member",
      assetId: "a1",
      messageId: "m1",
      messageKind: "chat",
      text: "@a @b @c @d @e",
    });
    expect(result.blocked).toBeNull();
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].rule.id).toBe("r1");
  });

  it("normalises and clamps ladder steps", () => {
    expect(parseLadderSteps([
      { count: 2, action: "restrict", durationHours: 9999 },
      { count: 1, action: "warning", message: "  hi \u0000 " },
      { count: 3, action: "explode" },
    ])).toEqual([
      { count: 1, action: "warning", message: "hi" },
      { count: 2, action: "restrict", durationHours: 720 },
    ]);
  });

  it("returns the default ladder when the cluster has none", async () => {
    const { service } = makeService();
    const ladder = await service.ladder("c1");
    expect(ladder.windowDays).toBe(30);
    expect(ladder.steps[0]).toMatchObject({ count: 1, action: "warning" });
  });

  it("deduplicates an automatic violation by message id", async () => {
    const inserted: string[] = [];
    const query = vi.fn(async (text: string) => {
      if (text.includes("INSERT INTO moderation.violations")) {
        if (inserted.includes("done")) return { rows: [], rowCount: 0 };
        inserted.push("done");
        return { rows: [{ id: "v1" }], rowCount: 1 };
      }
      if (text.includes("count(*)")) return { rows: [{ count: "1" }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });
    const { service, moderation } = makeService({ query });
    const findings = [{
      rule: {
        id: "r1",
        title: "No links",
        severity: "medium" as const,
        type: "links" as const,
        config: { mode: "no_links" },
        mode: "auto" as const,
        ladderSteps: [{ count: 1, action: "warning" as const }],
        ladderWindowDays: 30,
        severityJumpStep: null,
      },
      message: "Links are not allowed in this cluster.",
      evidence: { hosts: ["example.com"] },
      block: false,
    }];
    const input = {
      communityId: "c1",
      userId: "u1",
      role: "member" as const,
      assetId: "a1",
      messageId: "m1",
      messageKind: "chat" as const,
      text: "https://example.com",
    };
    await service.finalize(findings, input);
    await service.finalize(findings, input);
    expect(inserted).toHaveLength(1);
    expect(moderation.notify).toHaveBeenCalledTimes(1);
  });
});
