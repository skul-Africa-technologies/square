import { Controller, Get, Header, Inject, Req, Res } from "@nestjs/common";
import { ApiExcludeEndpoint, ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import type { FastifyReply, FastifyRequest } from "fastify";
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { register } from "prom-client";
import { timingSafeEqual } from "node:crypto";
import type { BackendConfig } from "@square/kernel";
import { DatabaseService, RedisService } from "@square/kernel";
import { Public } from "@square/kernel";
import { BACKEND_CONFIG } from "./tokens";
import { compareMigrations } from "./migration-status";
import { checkCloudinaryHealth } from "./cloudinary";

@Controller()
@ApiTags("health")
export class HealthController {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(BACKEND_CONFIG) private readonly config: BackendConfig,
  ) {}

  @Get("healthz")
  @Public()
  @ApiOperation({ summary: "Check gateway liveness" })
  @ApiResponse({ status: 200, description: "Gateway is alive" })
  health(): { status: "ok" } {
    return { status: "ok" };
  }

  @Get("readyz")
  @Public()
  @Header("Cache-Control", "no-store")
  @ApiOperation({ summary: "Check gateway dependencies" })
  @ApiResponse({ status: 200, description: "Gateway and dependencies are ready" })
  @ApiResponse({ status: 503, description: "A required dependency is unavailable" })
  async readiness(@Res() reply: FastifyReply): Promise<void> {
    const migrationsPath = resolve(__dirname, "../../db/migrations");
    const expectedMigrations = (await readdir(migrationsPath))
      .filter((name) => name.endsWith(".sql"))
      .sort();
    const [postgres, redis, cloudinary] = await Promise.allSettled([
      this.database.pool.query<{ name: string }>(
        "SELECT name FROM kernel.schema_migrations ORDER BY name",
      ),
      this.redis.probe(),
      checkCloudinaryHealth(this.config),
    ]);
    const cloudinaryHealth = cloudinary.status === "fulfilled"
      ? cloudinary.value
      : { status: "unavailable" as const, detail: "cloudinary check failed" };

    const appliedMigrations = postgres.status === "fulfilled"
      ? postgres.value.rows.map((row) => row.name)
      : [];
    const migrationStatus = compareMigrations(expectedMigrations, appliedMigrations);
    const redisReady = redis.status === "fulfilled" && redis.value === "PONG";
    const ready = postgres.status === "fulfilled" && migrationStatus.current && redisReady;
    const schema = {
      version: appliedMigrations.at(-1) ?? null,
      expectedVersion: expectedMigrations.at(-1) ?? null,
      pendingMigrations: migrationStatus.pending,
      unknownMigrations: migrationStatus.unknown,
    };

    reply.code(ready ? 200 : 503).send({
      status: ready ? "ready" : "degraded",
      schema,
      dependencies: {
        postgres: postgres.status === "fulfilled" && migrationStatus.current ? "ready" : "unready",
        redis: redisReady ? "ready" : "unready",
        // Non-fatal: media storage does not change the readiness status.
        cloudinary: cloudinaryHealth.status,
        cloudinaryDetail: cloudinaryHealth.detail ?? null,
      },
    });
  }

  @Get("metrics")
  @Public()
  @Header("Cache-Control", "no-store")
  @ApiExcludeEndpoint()
  async metrics(@Req() request: FastifyRequest, @Res() reply: FastifyReply): Promise<void> {
    const authorization = request.headers.authorization;
    const expectedToken = this.config.METRICS_TOKEN;
    const suppliedToken = authorization?.startsWith("Bearer ") ? authorization.slice(7) : "";
    const tokenAllowed =
      expectedToken !== undefined &&
      suppliedToken.length === expectedToken.length &&
      timingSafeEqual(Buffer.from(suppliedToken), Buffer.from(expectedToken));
    if (!tokenAllowed) {
      reply.code(404).send();
      return;
    }

    reply.type(register.contentType).send(await register.metrics());
  }
}
