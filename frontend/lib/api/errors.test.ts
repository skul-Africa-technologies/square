import { describe, expect, it } from "vitest";
import { ClientApiError, shouldRetryApiQuery } from "./errors";

describe("API query retry policy", () => {
  it("retries at most once for server errors, never for client or network errors", () => {
    expect(shouldRetryApiQuery(0, new ClientApiError({ code: "unavailable", message: "Down" }, 503))).toBe(true);
    expect(shouldRetryApiQuery(1, new ClientApiError({ code: "unavailable", message: "Down" }, 503))).toBe(false);
    expect(shouldRetryApiQuery(0, new ClientApiError({ code: "invalid", message: "Bad request" }, 400))).toBe(false);
    expect(shouldRetryApiQuery(0, new ClientApiError({ code: "network", message: "Offline" }))).toBe(false);
  });
});
