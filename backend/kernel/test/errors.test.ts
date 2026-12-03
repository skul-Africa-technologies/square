import { describe, expect, it, vi } from "vitest";
import { Logger } from "@nestjs/common";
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

  it("logs the underlying error with the request id without returning its stack", () => {
    const reply = {
      status: vi.fn().mockReturnThis(),
      send: vi.fn(),
    };
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({ id: "request-2" }),
        getResponse: () => reply,
      }),
    };
    const logger = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const error = new Error("database relation missing");

    new ApiExceptionFilter().catch(error, host as never);

    expect(logger).toHaveBeenCalledWith(
      expect.stringContaining("requestId=request-2"),
      error.stack,
    );
    expect(reply.send).toHaveBeenCalledWith({
      error: {
        code: "internal_error",
        message: "An unexpected error occurred",
        field: null,
        requestId: "request-2",
      },
    });
    expect(JSON.stringify(reply.send.mock.calls[0])).not.toContain(error.stack);
    logger.mockRestore();
  });
});
