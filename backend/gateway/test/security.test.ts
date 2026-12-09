import { generateKeyPairSync } from "node:crypto";
import { ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { SignJWT } from "jose";
import { describe, expect, it, vi } from "vitest";
import { CsrfGuard, JwtAuthGuard, parseBackendConfig } from "@square/kernel";

function contextFor(request: Record<string, unknown>, handler = () => undefined): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => handler,
    getClass: () => class {},
  } as unknown as ExecutionContext;
}

describe("gateway security guards", () => {
  const config = parseBackendConfig({ NODE_ENV: "test", DATABASE_URL: "postgresql://square:square@127.0.0.1:5432/square", CORS_ORIGINS: "http://localhost:3000", AUTH_CODE_PEPPER: "p".repeat(32) });

  it("allows an unauthenticated public route but default-denies protected routes", async () => {
    const publicHandler = () => undefined;
    const reflector = {
      getAllAndOverride: (key: string, targets: unknown[]) =>
        targets[0] === publicHandler && key === "square:public" ? true : undefined,
    } as unknown as Reflector;
    const guard = new JwtAuthGuard(config, reflector, {} as never);

    await expect(guard.canActivate(contextFor({ headers: {} }, publicHandler))).resolves.toBe(true);
    await expect(guard.canActivate(contextFor({ headers: {} }))).rejects.toMatchObject({
      status: 401,
      code: "unauthenticated",
    });
  });

  it("rejects dev_ access tokens unless AUTH_DEV_BYPASS is explicitly enabled", async () => {
    const reflector = {
      getAllAndOverride: () => undefined,
    } as unknown as Reflector;
    const database = {} as never;

    const strictConfig = parseBackendConfig({
      NODE_ENV: "development",
      DATABASE_URL: "postgresql://square:square@127.0.0.1:5432/square",
      AUTH_CODE_PEPPER: "p".repeat(32),
    });
    const strictGuard = new JwtAuthGuard(strictConfig, reflector, database);
    await expect(
      strictGuard.canActivate(contextFor({ headers: { cookie: "__Host-sq_access=dev_user123" } })),
    ).rejects.toMatchObject({ status: 401 });

    const bypassConfig = parseBackendConfig({
      NODE_ENV: "development",
      DATABASE_URL: "postgresql://square:square@127.0.0.1:5432/square",
      AUTH_CODE_PEPPER: "p".repeat(32),
      AUTH_DEV_BYPASS: "true",
    });
    const bypassGuard = new JwtAuthGuard(bypassConfig, reflector, database);
    const request: Record<string, unknown> = { headers: { cookie: "__Host-sq_access=dev_user123" } };
    await expect(bypassGuard.canActivate(contextFor(request))).resolves.toBe(true);
    expect((request.user as { id: string }).id).toBe("user123");
  });

  it("returns TOKEN_EXPIRED for an expired access token", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    const expiredToken = await new SignJWT({ sid: "session-1", tl: 1, v: 1 })
      .setProtectedHeader({ alg: "EdDSA" })
      .setIssuer("square")
      .setAudience("square-api")
      .setSubject("user-1")
      .setIssuedAt(Math.floor(Date.now() / 1000) - 60)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 30)
      .sign(privateKey);
    const guardedConfig = parseBackendConfig({
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://square:square@127.0.0.1:5432/square",
      JWT_PUBLIC_KEY: publicKey.export({ type: "spki", format: "pem" }).toString(),
    });
    const guard = new JwtAuthGuard(
      guardedConfig,
      { getAllAndOverride: () => undefined } as unknown as Reflector,
      {} as never,
    );

    await expect(
      guard.canActivate(
        contextFor({ headers: { cookie: `__Host-sq_access=${expiredToken}` } }),
      ),
    ).rejects.toMatchObject({ status: 401, code: "TOKEN_EXPIRED" });
  });

  it("uses Postgres as the source of truth for session revocation", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    const token = await new SignJWT({ sid: "session-1", tl: 1, v: 1 })
      .setProtectedHeader({ alg: "EdDSA" })
      .setIssuer("square")
      .setAudience("square-api")
      .setSubject("user-1")
      .setIssuedAt()
      .setExpirationTime("15m")
      .sign(privateKey);
    const guardedConfig = parseBackendConfig({
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://square:square@127.0.0.1:5432/square",
      JWT_PUBLIC_KEY: publicKey.export({ type: "spki", format: "pem" }).toString(),
    });
    const query = vi.fn(async () => ({ rows: [], rowCount: 0 }));
    const guard = new JwtAuthGuard(
      guardedConfig,
      { getAllAndOverride: () => undefined } as unknown as Reflector,
      { pool: { query } } as never,
    );

    await expect(
      guard.canActivate(contextFor({ headers: { cookie: `__Host-sq_access=${token}` } })),
    ).rejects.toMatchObject({ status: 401, code: "SESSION_REVOKED" });
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("FROM identity.sessions"),
      ["session-1", "user-1"],
    );
  });

  it("requires a matching same-origin CSRF value for cookie-authenticated writes", () => {
    const guard = new CsrfGuard(config);
    const request = {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        cookie: "__Host-sq_access=token; __Host-sq_csrf=0123456789abcdef",
        "x-square-csrf": "0123456789abcdef",
      },
    };

    expect(guard.canActivate(contextFor(request))).toBe(true);
    expect(() =>
      guard.canActivate(
        contextFor({
          ...request,
          headers: { ...request.headers, "x-square-csrf": "wrong-token-value" },
        }),
      ),
    ).toThrowError();
    expect(() =>
      guard.canActivate(
        contextFor({
          ...request,
          headers: { ...request.headers, origin: "https://attacker.example" },
        }),
      ),
    ).toThrowError();
  });
});
