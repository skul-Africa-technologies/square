import { timingSafeEqual } from "node:crypto";
import type { BackendConfig } from "@square/kernel";

const DOCS_WINDOW_MS = 60_000;
const DOCS_REQUEST_LIMIT = 30;

type DocsConfig = Pick<
  BackendConfig,
  "NODE_ENV" | "DOCS_ENABLED" | "DOCS_USER" | "DOCS_PASSWORD" | "DOCS_TOKEN"
>;

type RateWindow = { count: number; resetsAt: number };
type DocsDecision =
  | { allowed: true }
  | { allowed: false; status: 401 | 404 | 429; retryAfter?: number };

function constantTimeEqual(actual: string, expected: string): boolean {
  const actualBytes = Buffer.from(actual);
  const expectedBytes = Buffer.from(expected);
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}

function hasValidCredentials(authorization: string | undefined, config: DocsConfig): boolean {
  if (!authorization) return false;
  if (config.DOCS_TOKEN && authorization.startsWith("Bearer ")) {
    return constantTimeEqual(authorization.slice("Bearer ".length), config.DOCS_TOKEN);
  }
  if (config.DOCS_USER && config.DOCS_PASSWORD && authorization.startsWith("Basic ")) {
    const decoded = Buffer.from(authorization.slice("Basic ".length), "base64").toString("utf8");
    const separator = decoded.indexOf(":");
    if (separator < 0) return false;
    return constantTimeEqual(decoded.slice(0, separator), config.DOCS_USER)
      && constantTimeEqual(decoded.slice(separator + 1), config.DOCS_PASSWORD);
  }
  return false;
}

export class DocsAccessLimiter {
  private readonly windows = new Map<string, RateWindow>();

  constructor(private readonly config: DocsConfig) {}

  check(
    path: string,
    clientIp: string,
    authorization: string | undefined,
    now = Date.now(),
  ): DocsDecision {
    if (!path.startsWith("/docs") && path !== "/openapi.json") return { allowed: true };

    for (const [ip, window] of this.windows) {
      if (window.resetsAt <= now) this.windows.delete(ip);
    }

    const window = this.windows.get(clientIp);
    if (!window || window.resetsAt <= now) {
      this.windows.set(clientIp, { count: 1, resetsAt: now + DOCS_WINDOW_MS });
    } else {
      window.count += 1;
      if (window.count > DOCS_REQUEST_LIMIT) {
        return {
          allowed: false,
          status: 429,
          retryAfter: Math.max(1, Math.ceil((window.resetsAt - now) / 1000)),
        };
      }
    }

    if (this.config.NODE_ENV === "production" && !this.config.DOCS_ENABLED) {
      return { allowed: false, status: 404 };
    }
    if (
      this.config.NODE_ENV === "production"
      && !hasValidCredentials(authorization, this.config)
    ) {
      return { allowed: false, status: 401 };
    }
    return { allowed: true };
  }
}
