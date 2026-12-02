import { describe, expect, it, vi } from "vitest";
import { ApiException, ApiExceptionFilter } from "../src/errors";

describe("ApiExceptionFilter rate-limit responses", () => {
  it("includes Retry-After for rate-limited requests", () => {
    const reply = {
      header: vi.fn().mockReturnThis(),
      status: vi.fn().mockReturnThis(),
      send: vi.fn(),
    };
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({ id: "request-1" }),
        getResponse: () => reply,
      }),
    };

    new ApiExceptionFilter().catch(
      new ApiException(429, "rate_limited", "Too many requests", null, 7),
      host as never,
    );

    expect(reply.header).toHaveBeenCalledWith("Retry-After", "7");
    expect(reply.status).toHaveBeenCalledWith(429);
  });
});
