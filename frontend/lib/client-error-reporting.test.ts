import { afterEach, describe, expect, it, vi } from "vitest";
import { reportClientError } from "./client-error-reporting";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("client error reporting", () => {
  it("includes the stack and deduplicates the same error for 60 seconds", () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", { location: { pathname: "/c/club" } });
    vi.stubGlobal("navigator", { userAgent: "test browser" });
    const fetcher = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(null, { status: 201 }));
    vi.stubGlobal("fetch", fetcher);
    const error = new Error("community detail failed");

    reportClientError(error);
    reportClientError(error);

    expect(fetcher).toHaveBeenCalledOnce();
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({
      message: "community detail failed",
      route: "/c/club",
      stack: expect.stringContaining("community detail failed"),
    });

    vi.advanceTimersByTime(60_001);
    reportClientError(error);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("swallows reporting network failures", async () => {
    vi.stubGlobal("window", { location: { pathname: "/home" } });
    vi.stubGlobal("navigator", { userAgent: "test browser" });
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("offline");
    }));
    const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    expect(() => reportClientError(new Error("network failure"))).not.toThrow();
    await Promise.resolve();
    expect(warning).not.toHaveBeenCalled();
    warning.mockRestore();
  });
});
