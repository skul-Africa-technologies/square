import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as getMockStream } from "../../app/api/me/stream/route";
import {
  DELETE as deleteMockSession,
  POST as createMockSession,
} from "../../app/api/session/route";
import { middleware } from "../../middleware";
import { NextRequest } from "next/server";

describe("development-only API routes", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("does not expose the simulated stream in production", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const response = await getMockStream();

    expect(response.status).toBe(404);
  });

  it("does not expose mock session cookie helpers in production", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const createResponse = await createMockSession(new Request("https://app.example/api/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ userId: "user-1" }),
    }));
    const deleteResponse = await deleteMockSession();

    expect(createResponse.status).toBe(404);
    expect(deleteResponse.status).toBe(404);
    expect(createResponse.headers.get("set-cookie")).toBeNull();
    expect(deleteResponse.headers.get("set-cookie")).toBeNull();
  });

  it("lets unauthenticated API requests reach the API instead of redirecting to login", () => {
    const response = middleware(new NextRequest("https://app.example/api/auth/request-code", {
      method: "POST",
    }));

    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.get("location")).toBeNull();
  });
});
