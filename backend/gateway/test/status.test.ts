import { describe, expect, it } from "vitest";
import { explainConnectionError, parseTimeoutArgs } from "../src/status";

describe("database status CLI helpers", () => {
  it("uses a bounded timeout override", () => {
    expect(parseTimeoutArgs([])).toBe(5_000);
    expect(parseTimeoutArgs(["--", "--timeout", "15000"])).toBe(15_000);
    expect(parseTimeoutArgs(["--timeout", "15000"])).toBe(15_000);
    expect(parseTimeoutArgs(["--timeout=2500"])).toBe(2_500);
  });

  it("rejects malformed or out-of-range timeouts", () => {
    expect(() => parseTimeoutArgs(["--timeout"])).toThrow("--timeout must be an integer");
    expect(() => parseTimeoutArgs(["--timeout", "0"])).toThrow("--timeout must be an integer");
    expect(() => parseTimeoutArgs(["--timeout", "120001"])).toThrow("--timeout must be an integer");
    expect(() => parseTimeoutArgs(["--other"])).toThrow('Unknown option "--other"');
  });

  it("explains common database connection failures without printing credentials", () => {
    expect(explainConnectionError(new Error("connection timeout")))
      .toContain("increase --timeout");
    expect(explainConnectionError(Object.assign(new Error("no password"), { code: "28P01" })))
      .toContain("username and password");
    expect(explainConnectionError(Object.assign(new Error("certificate verify failed"), { code: "CERT_HAS_EXPIRED" })))
      .toContain("SSL/TLS connection failed");
  });
});
