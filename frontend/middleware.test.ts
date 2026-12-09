import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "./middleware";

describe("session route guards", () => {
  it.each(["__Host-sq_access=access", "__Secure-sq_access=access", "sq_session=mock"])(
    "recognizes the %s session cookie",
    (cookie) => {
      const response = middleware(new NextRequest("http://localhost:3000/settings", {
        headers: { cookie },
      }));

      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
    },
  );

  it.each(["__Host-sq_refresh=refresh", "__Secure-sq_refresh=refresh"])(
    "keeps a visitor with only the %s refresh cookie signed in",
    (cookie) => {
      const response = middleware(new NextRequest("http://localhost:3000/settings", {
        headers: { cookie },
      }));

      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
    },
  );

  it("sends a visitor with no session cookies to login", () => {
    const response = middleware(new NextRequest("http://localhost:3000/settings", {
      headers: { cookie: "__Host-sq_csrf=csrf" },
    }));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost:3000/login?next=%2Fsettings");
  });

  it("redirects an authenticated visitor away from login", () => {
    const response = middleware(new NextRequest("http://localhost:3000/login", {
      headers: { cookie: "__Host-sq_access=access" },
    }));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost:3000/home");
  });

  it.each([
    "/manifest.webmanifest",
    "/sw.js",
    "/icons/icon-192.png",
    "/icons/icon-512.png",
    "/icons/icon-maskable-512.png",
    "/install-prompt.js",
  ])("does not redirect unauthenticated PWA asset requests: %s", (pathname) => {
    const response = middleware(new NextRequest(`http://localhost:3000${pathname}`));

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });
});
