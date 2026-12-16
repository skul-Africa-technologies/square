import { describe, expect, it } from "vitest";
import {
  gatewayRequestHeaders,
  gatewayRequestUrl,
  gatewayResponseHeaders,
} from "./gateway-proxy";

describe("same-origin gateway proxy helpers", () => {
  it("adds the version prefix and preserves query parameters", () => {
    expect(gatewayRequestUrl("https://gateway.example", ["dm", "conversations"], "?limit=20").href)
      .toBe("https://gateway.example/v1/dm/conversations?limit=20");
  });

  it("keeps health checks outside the version prefix", () => {
    expect(gatewayRequestUrl("https://gateway.example", ["healthz"], "").pathname)
      .toBe("/healthz");
  });

  it("rejects gateway URLs containing credentials or a path", () => {
    expect(() => gatewayRequestUrl("https://user:pass@gateway.example", ["me"], "")).toThrow();
    expect(() => gatewayRequestUrl("https://gateway.example/v1", ["me"], "")).toThrow();
  });

  it("forwards session and CSRF headers and supplies a request ID", () => {
    const headers = gatewayRequestHeaders(new Request("https://app.example/api/me", {
      headers: {
        cookie: "session=abc",
        "x-request-id": "caller-controlled",
        "x-square-csrf": "csrf-token",
        "x-client-version": "1.0.0+abcdef0",
        "x-square-installed": "1",
      },
    }), undefined, "8c785a67-ff04-4466-8588-9d6381e72195");

    expect(headers.get("cookie")).toBe("session=abc");
    expect(headers.get("x-square-csrf")).toBe("csrf-token");
    expect(headers.get("x-client-version")).toBe("1.0.0+abcdef0");
    expect(headers.get("x-square-installed")).toBe("1");
    expect(headers.get("x-request-id")).toBe("8c785a67-ff04-4466-8588-9d6381e72195");
  });

  it("forwards card upload headers with the original multipart Content-Type boundary and filename", () => {
    const contentType = "multipart/form-data; boundary=----SquareBoundary123";
    const headers = gatewayRequestHeaders(new Request("https://app.example/api/cards/attachments", {
      method: "POST",
      headers: {
        "content-type": contentType,
        "x-file-name": "event%20brief.pdf",
      },
    }), undefined, "8c785a67-ff04-4466-8588-9d6381e72195");

    expect(headers.get("content-type")).toBe(contentType);
    expect(headers.get("x-file-name")).toBe("event%20brief.pdf");
  });

  it("maps only a same-origin development request to the configured HTTPS frontend origin", () => {
    const sameOrigin = gatewayRequestHeaders(new Request("http://localhost:3000/api/auth/request-code", {
      method: "POST",
      headers: { origin: "http://localhost:3000" },
    }), "https://square.pxxl.click");
    const crossOrigin = gatewayRequestHeaders(new Request("http://localhost:3000/api/auth/request-code", {
      method: "POST",
      headers: { origin: "https://attacker.example" },
    }), "https://square.pxxl.click");

    expect(sameOrigin.get("origin")).toBe("https://square.pxxl.click");
    expect(crossOrigin.get("origin")).toBe("https://attacker.example");
  });

  it("rejects a development proxy origin that is not an exact HTTPS origin", () => {
    expect(() => gatewayRequestHeaders(new Request("http://localhost:3000/api/me", {
      headers: { origin: "http://localhost:3000" },
    }), "https://square.pxxl.click/path")).toThrow(/HTTPS origin/);
  });

  it("preserves redirects and multiple session cookies while disabling cache", () => {
    const upstream = new Response(null, {
      status: 302,
      headers: {
        location: "https://accounts.google.com/o/oauth2/v2/auth",
        "cache-control": "public, max-age=60",
      },
    });
    upstream.headers.append(
      "set-cookie",
      "sq_access=token; Path=/; Domain=.onrender.com; HttpOnly; Secure; SameSite=Lax",
    );
    upstream.headers.append(
      "set-cookie",
      "__Host-sq_state=value; Path=/; HttpOnly; Secure; SameSite=Lax",
    );

    const headers = gatewayResponseHeaders(upstream);
    expect(headers.get("location")).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(headers.getSetCookie()).toEqual([
      "sq_access=token; Path=/; HttpOnly; Secure; SameSite=Lax",
      "__Host-sq_state=value; Path=/; HttpOnly; Secure; SameSite=Lax",
    ]);
    expect(headers.get("cache-control")).toBe("no-store");
  });

  it("preserves the cache policy only for the public client-version endpoint", () => {
    const upstream = new Response(null, {
      headers: { "cache-control": "public, max-age=300" },
    });

    expect(gatewayResponseHeaders(upstream, true).get("cache-control"))
      .toBe("public, max-age=300");
  });
});
