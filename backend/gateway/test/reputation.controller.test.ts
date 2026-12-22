import { describe, expect, it, vi } from "vitest";
import type { BackendConfig, DatabaseService, RedisRateLimiter, RedisService } from "@square/kernel";
import { ReputationController } from "../src/reputation.controller";
import { ReputationService } from "../src/reputation.service";
import { DEFAULT_SCORING } from "../src/reputation.config";

const request = {
  user: { id: "user-1", sessionId: "s", trustLevel: 1, sessionVersion: 1 },
} as never;

const ALLOWED_KEYS = [
  "rank",
  "position",
  "xpTotal",
  "currentRankMinXp",
  "nextRank",
  "nextRankMinXp",
  "xpToNext",
  "progressPercent",
  "isMaxRank",
  "achievedAt",
  "frozen",
  "ladder",
  "lastCelebratedRank",
];

function makeController(handlers: {
  query?: (sql: string) => { rows: Record<string, unknown>[]; rowCount: number } | undefined;
  tx?: (sql: string) => { rows: Record<string, unknown>[]; rowCount: number } | undefined;
  exposeXp?: boolean;
}) {
  const query = vi.fn(async (sql: string, _params?: unknown[]) => handlers.query?.(sql) ?? { rows: [], rowCount: 0 });
  const tx = vi.fn(async (sql: string, _params?: unknown[]) => handlers.tx?.(sql) ?? { rows: [], rowCount: 0 });
  const database = {
    pool: { query },
    transaction: vi.fn(async (work: (client: unknown) => Promise<unknown>) => work({ query: tx })),
  } as unknown as DatabaseService;
  const set = vi.fn(async () => "OK");
  const redis = { client: { set } } as unknown as RedisService;
  const rateLimiter = { consume: vi.fn(async () => ({ allowed: true })) } as unknown as RedisRateLimiter;
  const backend = { RANK_EXPOSE_XP: handlers.exposeXp ?? true } as unknown as BackendConfig;
  const service = new ReputationService(DEFAULT_SCORING);
  const publicRanks = {
    load: vi.fn(async (ids: string[]) => new Map(ids.map(id => [id, "node"]))),
    store: vi.fn(async () => undefined),
  };
  const controller = new ReputationController(service, database, redis, rateLimiter, DEFAULT_SCORING, backend, publicRanks as never);
  const reply = { header: vi.fn() } as never;
  return { controller, query, tx, set, reply };
}

const defsRows = {
  rows: [
    { key: "nobis", position: 1, min_xp: "0" },
    { key: "node", position: 2, min_xp: "100" },
  ],
  rowCount: 2,
};

const progressTx = (sql: string) => {
  if (sql.includes("rank_definitions")) return defsRows;
  if (sql.includes("member_progress")) return { rows: [{ xp_total: "120", rank_key: "node", rank_achieved_at: null, xp_frozen_until: null }], rowCount: 1 };
  return undefined;
};

describe("ReputationController", () => {
  it("returns the public rank key only", async () => {
    const { controller, query } = makeController({
      query: (sql) => {
        if (sql.includes("users.profiles")) return { rows: [{ id: "user-2" }], rowCount: 1 };
        if (sql.includes("member_progress")) return { rows: [{ rank_key: "node" }], rowCount: 1 };
        return undefined;
      },
    });
    const result = await controller.publicRank("Node");
    expect(result).toEqual({ rank: "node" });
    // Contract: public payload never leaks progress, thresholds, ladder or dates.
    expect(Object.keys(result as object)).toEqual(["rank"]);
    expect(JSON.stringify(result)).not.toMatch(/minXp|xpTotal|ladder|achievedAt/);
    expect(query.mock.calls[0][1]).toEqual(["node"]);
  });

  it("404s for an unknown username", async () => {
    const { controller } = makeController({ query: () => ({ rows: [], rowCount: 0 }) });
    await expect(controller.publicRank("ghost")).rejects.toMatchObject({ status: 404, code: "not_found" });
  });

  it("/me/rank matches a strict key allowlist", async () => {
    const { controller, reply } = makeController({ tx: progressTx });
    const progress = (await controller.myRank(request, reply)) as Record<string, unknown>;
    expect(Object.keys(progress).sort()).toEqual([...ALLOWED_KEYS].sort());
    expect(progress.rank).toBe("node");
    expect(progress.xpTotal).toBe(120);
    const ladder = progress.ladder as Record<string, unknown>[];
    expect(ladder.map((l) => l.key)).toEqual(["nobis", "node"]);
    for (const item of ladder) {
      expect(Object.keys(item).sort()).toEqual(["achievedAt", "key", "minXp", "position", "state"]);
    }
  });

  it("RANK_EXPOSE_XP=false omits xpTotal and numeric thresholds", async () => {
    const { controller, reply } = makeController({ tx: progressTx, exposeXp: false });
    const progress = (await controller.myRank(request, reply)) as Record<string, unknown>;
    expect(progress).not.toHaveProperty("xpTotal");
    expect(JSON.stringify(progress)).not.toMatch(/minXp/);
    const ladder = progress.ladder as Record<string, unknown>[];
    for (const item of ladder) expect(Object.keys(item).sort()).toEqual(["key", "position", "state"]);
  });

  it("removed member endpoints no longer exist", async () => {
    const { controller } = makeController({});
    expect((controller as unknown as Record<string, unknown>).myRankActivity).toBeUndefined();
    expect((controller as unknown as Record<string, unknown>).myRankRequirements).toBeUndefined();
    expect((controller as unknown as Record<string, unknown>).myRankHistory).toBeUndefined();
  });

  it("marks the seen rank in redis", async () => {
    const { controller, set } = makeController({ query: () => ({ rows: [{ rank_key: "node" }], rowCount: 1 }) });
    await expect(controller.markSeen(request)).resolves.toEqual({ rank: "node" });
    expect(set).toHaveBeenCalledWith("rank:seen:user-1", "node");
  });
});