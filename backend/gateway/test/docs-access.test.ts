import { describe, expect, it } from "vitest";
import { parseBackendConfig } from "@square/kernel";
import { DocsAccessLimiter } from "../src/docs-access";

const productionConfig = (extra: Record<string, string> = {}) =>
  parseBackendConfig({
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://square:secret@db.example/square?sslmode=require",
    REDIS_URL: "rediss://square:secret@redis.example:6379",
    CORS_ORIGINS: "https://square.example",
    METRICS_TOKEN: "m".repeat(32),
    JWT_PUBLIC_KEY: "-----BEGIN PUBLIC KEY-----\npublic-key\n-----END PUBLIC KEY-----",
    JWT_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\nprivate-key\n-----END PRIVATE KEY-----",
    AUTH_CODE_PEPPER: "p".repeat(32),
    REFRESH_TOKEN_SECRET: "r".repeat(32),
    RESEND_API_KEY: "resend_test_key",
    RESEND_SENDER_EMAIL: "auth@example.com",
    ...extra,
  });

describe("production API documentation access", () => {
  it("hides docs by default", () => {
    const limiter = new DocsAccessLimiter(productionConfig());
    expect(limiter.check("/docs", "127.0.0.1", undefined)).toEqual({ allowed: false, status: 404 });
  });

  it("requires a matching token when docs are enabled", () => {
    const limiter = new DocsAccessLimiter(productionConfig({
      DOCS_ENABLED: "true",
      DOCS_TOKEN: "d".repeat(32),
    }));

    expect(limiter.check("/openapi.json", "127.0.0.1", undefined)).toEqual({ allowed: false, status: 401 });
    expect(limiter.check("/openapi.json", "127.0.0.1", `Bearer ${"d".repeat(32)}`)).toEqual({ allowed: true });
  });

  it("supports HTTP Basic credentials", () => {
    const limiter = new DocsAccessLimiter(productionConfig({
      DOCS_ENABLED: "true",
      DOCS_USER: "ci-docs",
      DOCS_PASSWORD: "p".repeat(20),
    }));
    const basic = Buffer.from(`ci-docs:${"p".repeat(20)}`).toString("base64");

    expect(limiter.check("/docs", "127.0.0.1", `Basic ${basic}`)).toEqual({ allowed: true });
  });

  it("rate limits docs requests by client IP", () => {
    const limiter = new DocsAccessLimiter(productionConfig({
      DOCS_ENABLED: "true",
      DOCS_TOKEN: "d".repeat(32),
    }));
    const authorization = `Bearer ${"d".repeat(32)}`;
    for (let request = 0; request < 30; request += 1) {
      expect(limiter.check("/openapi.json", "127.0.0.1", authorization, 1000)).toEqual({ allowed: true });
    }

    expect(limiter.check("/openapi.json", "127.0.0.1", authorization, 1000))
      .toEqual({ allowed: false, status: 429, retryAfter: 60 });
  });
});
