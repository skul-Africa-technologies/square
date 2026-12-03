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

  it("redirects an authenticated visitor away from login", () => {
    const response = middleware(new NextRequest("http://localhost:3000/login", {
      headers: { cookie: "__Host-sq_access=access" },
    }));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost:3000/home");
  });
});
