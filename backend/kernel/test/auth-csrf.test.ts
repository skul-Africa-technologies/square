import { describe, expect, it, vi } from "vitest";
import type { BackendConfig } from "../src/config";
import { CsrfGuard, JwtAuthGuard, OPTIONAL_AUTH_ROUTE } from "../src/auth";

function context(request: Record<string, unknown>) {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  };
}

describe("CsrfGuard client error reporting", () => {
  const guard = new CsrfGuard({
    CORS_ORIGINS: ["https://app.example"],
  } as BackendConfig);

  it("allows the exact client error endpoint with a session cookie and no CSRF token", () => {
    expect(guard.canActivate(context({
      method: "POST",
      url: "/v1/client-errors",
      headers: {
        origin: "https://app.example",
        cookie: "__Host-sq_access=session",
      },
    }) as never)).toBe(true);
  });

  it("still requires CSRF protection for other signed-in write endpoints", () => {
    expect(() => guard.canActivate(context({
      method: "POST",
      url: "/v1/communities",
      headers: {
        origin: "https://app.example",
        cookie: "__Host-sq_access=session",
      },
    }) as never)).toThrowError();
  });

  it("still requires an allowed origin for client error reports", () => {
    expect(() => guard.canActivate(context({
      method: "POST",
      url: "/v1/client-errors",
      headers: {
        origin: "https://attacker.example",
        cookie: "__Host-sq_access=session",
      },
    }) as never)).toThrowError();
  });
});

describe("JwtAuthGuard optional authentication", () => {
  const config = {
    AUTH_DEV_BYPASS: true,
    NODE_ENV: "test",
    COOKIE_DOMAIN: undefined,
    JWT_PUBLIC_KEY: "",
  } as BackendConfig;

  it("allows anonymous requests to optional-auth routes", async () => {
    const reflector = {
      getAllAndOverride: vi.fn((key: string) => key === OPTIONAL_AUTH_ROUTE),
    };
    const guard = new JwtAuthGuard(config, reflector as never, {} as never);
    const request = { headers: {} };
    const executionContext = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({ getRequest: () => request }),
    };

    await expect(guard.canActivate(executionContext as never)).resolves.toBe(true);
    expect(request).not.toHaveProperty("user");
  });

  it("hydrates a valid development session on optional-auth routes", async () => {
    const reflector = {
      getAllAndOverride: vi.fn((key: string) => key === OPTIONAL_AUTH_ROUTE),
    };
    const guard = new JwtAuthGuard(config, reflector as never, {} as never);
    const request = { headers: { cookie: "__Host-sq_access=dev_user-1" } };
    const executionContext = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({ getRequest: () => request }),
    };

    await expect(guard.canActivate(executionContext as never)).resolves.toBe(true);
    expect(request).toMatchObject({ user: { id: "user-1" } });
  });
});
