import "reflect-metadata";
import { config as loadDotEnv } from "dotenv";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, NestFastifyApplication } from "@nestjs/platform-fastify";
import { SwaggerModule } from "@nestjs/swagger";
import { RequestMethod } from "@nestjs/common";
import compress from "@fastify/compress";
import helmet from "@fastify/helmet";
import type { IncomingMessage } from "node:http";
import type { Http2ServerRequest } from "node:http2";
import { ApiException, ApiExceptionFilter, parseBackendConfig, validateJwtKeyPair } from "@square/kernel";
import { collectDefaultMetrics, Counter, Histogram, register as metricsRegistry } from "prom-client";
import { DocsAccessLimiter } from "./docs-access";
import { createOpenApiDocument } from "./openapi";
import { logCloudinaryBootCheck } from "./cloudinary";
import { assertRequestContentType } from "./request-content-type";

function compareClientVersions(left: string, right: string): number {
  const parse = (version: string) => {
    const [core] = version.split(/[+-]/, 1);
    if (!/^\d+\.\d+\.\d+$/.test(core)) return null;
    return core.split(".").map(Number);
  };
  const a = parse(left);
  const b = parse(right);
  if (!a || !b) return -1;
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] - b[index];
  }
  return 0;
}

async function bootstrap(): Promise<void> {
  loadDotEnv({ path: resolve(__dirname, "../../.env"), quiet: true });
  const config = parseBackendConfig(process.env);
  await validateJwtKeyPair(config);
  const { AppModule } = await import("./app.module");

  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({
      logger: {
        level: config.NODE_ENV === "development" ? "info" : "warn",
        redact: {
          paths: [
            "req.headers.authorization",
            "req.headers.cookie",
            "req.headers.x-square-csrf",
            "req.headers.x-api-key",
            "req.url",
          ],
          censor: "[redacted]",
        },
      },
      bodyLimit: 64 * 1024,
      requestIdHeader: false,
      genReqId: (request: IncomingMessage | Http2ServerRequest) => {
        const forwardedId = request.headers["x-request-id"];
        return typeof forwardedId === "string" &&
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(forwardedId)
          ? forwardedId
          : randomUUID();
      },
      trustProxy: false,
    }),
    { bufferLogs: true },
  );
  const fastify = app.getHttpAdapter().getInstance();
  fastify.addContentTypeParser(
    ["image/png", "image/jpeg", "image/webp"],
    { parseAs: "buffer", bodyLimit: 11 * 1024 * 1024 },
    (_request, body, done) => done(null, body),
  );
  // Card attachments (pictures + office files) upload as raw buffers, max 10 MB each.
  fastify.addContentTypeParser(
    [
      "image/gif",
      "application/pdf", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "text/plain", "text/csv", "application/zip", "application/x-zip-compressed", "application/octet-stream",
    ],
    { parseAs: "buffer", bodyLimit: 11 * 1024 * 1024 },
    (_request, body, done) => done(null, body),
  );
  // Parse video bodies only so the content-type guard can return a clear 415.
  fastify.addContentTypeParser(
    ["video/mp4", "video/webm", "video/quicktime", "video/x-msvideo", "video/x-matroska", "video/ogg", "video/mpeg"],
    { parseAs: "buffer", bodyLimit: 11 * 1024 * 1024 },
    (_request, body, done) => done(null, body),
  );
  const requestStartedAt = new WeakMap<object, number>();
  const requestCounter = new Counter({
    name: "square_http_requests_total",
    help: "Completed HTTP requests served by the gateway",
    labelNames: ["method", "route", "status"] as const,
  });
  const requestDuration = new Histogram({
    name: "square_http_request_duration_seconds",
    help: "Gateway request duration in seconds",
    labelNames: ["method", "route"] as const,
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.2, 0.5, 1, 2, 5],
  });
  const docsAccess = new DocsAccessLimiter(config);

  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    hsts: config.NODE_ENV === "production" ? { maxAge: 15_552_000, includeSubDomains: true } : false,
  });
  await app.register(compress, { global: true });
  app.enableCors({
    origin: config.CORS_ORIGINS,
    credentials: true,
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "X-File-Name", "X-Square-CSRF", "X-Client-Version", "X-Square-Installed", "Idempotency-Key", "If-Match", "Last-Event-ID"],
    maxAge: 600,
  });
  fastify.addHook("onRequest", async (request, reply) => {
    requestStartedAt.set(request, performance.now());
    reply.header("X-Request-Id", request.id);
  });
  fastify.addHook("onRequest", async (request, reply) => {
    const path = new URL(request.url, "http://localhost").pathname;
    const contentLength = Number(request.headers["content-length"]);
    if (
      request.method === "POST" &&
      /^\/v1\/communities\/[^/]+\/media\/(icon|banner)$/.test(path) &&
      Number.isFinite(contentLength) &&
      contentLength > 6 * 1024 * 1024
    ) {
      reply.code(413).send({
        error: {
          code: "payload_too_large",
          message: `The image is too large. Use an image of ${path.endsWith("/banner") ? 4 : 5} MB or less.`,
          field: "file",
          requestId: request.id,
        },
      });
    }
    if (
      request.method === "POST" &&
      path === "/v1/client-errors" &&
      Number.isFinite(contentLength) &&
      contentLength > 8 * 1024
    ) {
      reply.code(413).send({
        error: {
          code: "request_too_large",
          message: "Client error reports must be 8 KB or smaller",
          field: null,
          requestId: request.id,
        },
      });
    }
  });
  fastify.addHook("onRequest", async (request, reply) => {
    const path = new URL(request.url, "http://localhost").pathname;
    if (!path.startsWith("/docs") && path !== "/openapi.json") return;

    reply.header("X-Robots-Tag", "noindex, nofollow");
    reply.header("Cache-Control", "no-store");
    const decision = docsAccess.check(path, request.ip, request.headers.authorization);
    if (decision.allowed) return;
    if (decision.status === 401) reply.header("WWW-Authenticate", 'Basic realm="Square API documentation"');
    if (decision.retryAfter) reply.header("Retry-After", String(decision.retryAfter));
    reply.code(decision.status).send({
      error: {
        code: decision.status === 429 ? "rate_limited" : decision.status === 401 ? "docs_auth_required" : "not_found",
        message: decision.status === 429
          ? "Too many documentation requests"
          : decision.status === 401
            ? "Documentation credentials are required"
            : "Not found",
      },
    });
  });
  fastify.addHook("onRequest", async (request, reply) => {
    const path = new URL(request.url, "http://localhost").pathname;
    if (
      !path.startsWith("/v1/") ||
      path === "/v1/meta/client" ||
      path === "/v1/auth/google/start" ||
      path === "/v1/auth/google/callback"
    ) return;
    const header = request.headers["x-client-version"];
    const clientVersion = Array.isArray(header) ? header[0] : header;
    if (
      (!clientVersion && config.NODE_ENV !== "production") ||
      (clientVersion && compareClientVersions(clientVersion, config.MIN_CLIENT_VERSION) >= 0)
    ) return;
    reply.code(426).send({
      error: {
        code: "CLIENT_UPGRADE_REQUIRED",
        message: "Update Square to continue.",
        field: null,
        requestId: request.id,
      },
    });
  });
  fastify.addHook("preValidation", async (request) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) {
      const hasBody =
        (request.headers["content-length"] !== undefined && Number(request.headers["content-length"]) > 0) ||
        request.headers["transfer-encoding"] !== undefined;
      if (!hasBody) return;
      const path = new URL(request.url, "http://localhost").pathname;
      assertRequestContentType({
        method: request.method,
        path,
        contentType: request.headers["content-type"],
      });
      if (path === "/v1/client-errors") {
        const bodySize = Buffer.byteLength(JSON.stringify(request.body ?? null), "utf8");
        if (bodySize > 8 * 1024) {
          throw new ApiException(413, "request_too_large", "Client error reports must be 8 KB or smaller");
        }
      }
    }
  });
  fastify.addHook("onResponse", async (request, reply) => {
    const route = request.routeOptions.url ?? "unmatched";
    requestCounter.inc({ method: request.method, route, status: String(reply.statusCode) });
    const startedAt = requestStartedAt.get(request);
    if (startedAt !== undefined) requestDuration.observe({ method: request.method, route }, (performance.now() - startedAt) / 1000);
  });

  app.setGlobalPrefix("v1", {
    exclude: [
      { path: "healthz", method: RequestMethod.GET },
      { path: "readyz", method: RequestMethod.GET },
      { path: "metrics", method: RequestMethod.GET },
    ],
  });
  app.useGlobalFilters(new ApiExceptionFilter());
  app.enableShutdownHooks();
  metricsRegistry.setDefaultLabels({ service: "gateway", environment: config.NODE_ENV });
  collectDefaultMetrics({ register: metricsRegistry });

  if (config.NODE_ENV !== "production" || config.DOCS_ENABLED) {
    const document = createOpenApiDocument(app);
    SwaggerModule.setup("docs", app, document, {
      jsonDocumentUrl: "/openapi.json",
      swaggerOptions: { persistAuthorization: false },
    });
  }

  await app.listen(config.PORT, "0.0.0.0");
  fastify.log.info({ port: config.PORT, services: config.SERVICES }, "Square backend gateway listening");
  // Boot-time media storage self-check. Never fatal.
  await logCloudinaryBootCheck(config);
}

bootstrap().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "unknown startup error";
  process.stderr.write(`backend startup failed: ${message}\n`);
  process.exitCode = 1;
});
