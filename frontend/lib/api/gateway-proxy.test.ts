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
      headers: { cookie: "session=abc", "x-square-csrf": "csrf-token" },
    }));

    expect(headers.get("cookie")).toBe("session=abc");
    expect(headers.get("x-square-csrf")).toBe("csrf-token");
    expect(headers.get("x-request-id")).toBeTruthy();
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

  it("strips cookie domains and disables response caching", () => {
    const upstream = new Response(null, {
      headers: {
        "set-cookie": "sq_access=token; Path=/; Domain=.onrender.com; HttpOnly; Secure",
        "cache-control": "public, max-age=60",
      },
    });

    const headers = gatewayResponseHeaders(upstream);
    expect(headers.getSetCookie()).toEqual(["sq_access=token; Path=/; HttpOnly; Secure"]);
    expect(headers.get("cache-control")).toBe("no-store");
  });
});
