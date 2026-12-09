import { describe, expect, it, vi } from "vitest";
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import type { FastifyReply } from "fastify";
import { parseBackendConfig } from "@square/kernel";
import { HealthController } from "../src/health.controller";

async function expectedMigrations(): Promise<string[]> {
  return (await readdir(resolve(__dirname, "../../db/migrations")))
    .filter((name) => name.endsWith(".sql"))
    .sort();
}

function replyMock() {
  const reply = {
    code: vi.fn().mockReturnThis(),
    send: vi.fn(),
  };
  return reply as unknown as FastifyReply & typeof reply;
}

describe("HealthController", () => {
  const config = parseBackendConfig({ NODE_ENV: "test", DATABASE_URL: "postgresql://square:square@127.0.0.1:5432/square" });

  it("reports the applied schema version and ready status when migrations are current", async () => {
    const migrations = await expectedMigrations();
    const controller = new HealthController(
      {
        pool: {
          query: vi.fn().mockResolvedValue({
            rows: migrations.map((name) => ({ name })),
          }),
        },
      } as never,
      { probe: vi.fn().mockResolvedValue("PONG") } as never,
      config,
    );
    const reply = replyMock();

    await controller.readiness(reply);

    expect(reply.code).toHaveBeenCalledWith(200);
    expect(reply.send).toHaveBeenCalledWith({
      status: "ready",
      schema: {
        version: migrations.at(-1),
        expectedVersion: migrations.at(-1),
        pendingMigrations: [],
        unknownMigrations: [],
      },
      dependencies: {
        postgres: "ready",
        redis: "ready",
        cloudinary: "not_configured",
        cloudinaryDetail: null,
      },
    });
  });

  it("returns 503 with pending migration details when the schema is behind", async () => {
    const migrations = await expectedMigrations();
    const controller = new HealthController(
      { pool: { query: vi.fn().mockResolvedValue({ rows: migrations.slice(0, -1).map((name) => ({ name })) }) } } as never,
      { probe: vi.fn().mockResolvedValue("PONG") } as never,
      config,
    );
    const reply = replyMock();

    await controller.readiness(reply);

    expect(reply.code).toHaveBeenCalledWith(503);
    expect(reply.send).toHaveBeenCalledWith({
      status: "degraded",
      schema: {
        version: migrations.at(-2),
        expectedVersion: migrations.at(-1),
        pendingMigrations: [migrations.at(-1)],
        unknownMigrations: [],
      },
      dependencies: {
        postgres: "unready",
        redis: "ready",
        cloudinary: "not_configured",
        cloudinaryDetail: null,
      },
    });
  });

  it("returns degraded readiness without leaking dependency error details", async () => {
    const migrations = await expectedMigrations();
    const controller = new HealthController(
      { pool: { query: vi.fn().mockRejectedValue(new Error("postgres://secret@host")) } } as never,
      { probe: vi.fn().mockResolvedValue("PONG") } as never,
      config,
    );
    const reply = replyMock();

    await controller.readiness(reply);

    expect(reply.code).toHaveBeenCalledWith(503);
    expect(JSON.stringify(reply.send.mock.calls[0])).not.toContain("secret");
    expect(reply.send).toHaveBeenCalledWith({
      status: "degraded",
      schema: {
        version: null,
        expectedVersion: migrations.at(-1),
        pendingMigrations: migrations,
        unknownMigrations: [],
      },
      dependencies: {
        postgres: "unready",
        redis: "ready",
        cloudinary: "not_configured",
        cloudinaryDetail: null,
      },
    });
  });
});
