import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as proxyStream } from "../../app/api/me/stream/route";
import { GET as proxyApiGet, POST as proxyApiPost } from "../../app/api/[...path]/route";
import {
  DELETE as deleteMockSession,
  POST as createMockSession,
} from "../../app/api/session/route";
import { middleware } from "../../middleware";
import { NextRequest } from "next/server";

describe("development-only API routes", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("proxies the authenticated SSE route without following redirects or caching", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("GATEWAY_URL", "https://gateway.example");
    let requestedUrl: URL | undefined;
    let fetchInit: RequestInit | undefined;
    const fetchMock = vi.fn(async (input: URL, init: RequestInit) => {
      requestedUrl = input;
      fetchInit = init;
      return new Response(null, {
        status: 302,
        headers: { location: "https://identity.example/continue" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const request = new NextRequest("https://app.example/api/me/stream", {
      headers: { cookie: "sq_session=private-session" },
    });
    const response = await proxyStream(request);

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://identity.example/continue");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("connection")).toBeNull();
    expect(requestedUrl).toEqual(new URL("https://gateway.example/v1/stream"));
    expect(fetchInit).toMatchObject({ cache: "no-store", redirect: "manual" });
    expect(new Headers(fetchInit?.headers).get("cookie")).toBe("sq_session=private-session");
  });

  it("keeps the reaction SSE proxy streaming without a fixed timeout or hop-by-hop headers", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("GATEWAY_URL", "https://gateway.example");
    let fetchInit: RequestInit | undefined;
    const fetchMock = vi.fn(async (_input: URL, init: RequestInit) => {
      fetchInit = init;
      return new Response("event: reaction.resync\ndata: {}\n\n", {
        headers: {
          "content-type": "text/event-stream",
          "cache-control": "no-cache",
          connection: "keep-alive",
        },
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    const request = new NextRequest("https://app.example/api/reactions/stream?scope=dm&roomId=conversation-1");

    const response = await proxyApiGet(request, {
      params: Promise.resolve({ path: ["reactions", "stream"] }),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("connection")).toBeNull();
    expect(fetchInit?.signal).toBe(request.signal);
  });

  it("passes a multipart upload body through the proxy and keeps its boundary", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("GATEWAY_URL", "https://gateway.example");
    const boundary = "----SquareBoundary42";
    const payload = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="photo.jpg"\r\nContent-Type: image/jpeg\r\n\r\nfake-jpeg\r\n--${boundary}--\r\n`;
    let fetchInit: RequestInit | undefined;
    const fetchMock = vi.fn(async (_input: URL, init: RequestInit) => {
      fetchInit = init;
      return Response.json({ id: "att-1" });
    });
    vi.stubGlobal("fetch", fetchMock);
    const request = new NextRequest("https://app.example/api/cards/attachments", {
      method: "POST",
      headers: {
        "content-type": `multipart/form-data; boundary=${boundary}`,
        "x-file-name": "photo.jpg",
      },
      body: payload,
    });

    const response = await proxyApiPost(request, {
      params: Promise.resolve({ path: ["cards", "attachments"] }),
    });

    expect(response.status).toBe(200);
    expect(new Headers(fetchInit?.headers).get("content-type")).toBe(`multipart/form-data; boundary=${boundary}`);
    expect(new Headers(fetchInit?.headers).get("x-file-name")).toBe("photo.jpg");
    expect(await new Response(fetchInit?.body).text()).toBe(payload);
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
