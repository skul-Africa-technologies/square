import { clientErrorReportRequestSchema } from "@square/shared";

const BUILD_ID = process.env.NEXT_PUBLIC_APP_VERSION || "unknown";
const reported = new Map<string, number>();

function safeText(value: string, limit: number): string {
  return value
    .replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/\b[\w.%+-]+@[\w.-]+\.[A-Z]{2,}\b/gi, "[email]")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi, "[id]")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .trim()
    .slice(0, limit);
}

export function reportClientError(error: unknown): void {
  if (typeof window === "undefined") return;
  try {
    const rawMessage = error instanceof Error
      ? error.message || error.name
      : typeof error === "string"
        ? error
        : "Unhandled client error";
    const rawStack = error instanceof Error ? error.stack : undefined;
    const message = safeText(rawMessage, 1_000);
    const stack = rawStack ? safeText(rawStack, 6_000) : undefined;
    const now = Date.now();
    const signature = `${message}\0${stack ?? ""}`;
    const lastReported = reported.get(signature);
    if (lastReported !== undefined && now - lastReported < 60_000) return;
    for (const [key, timestamp] of reported) {
      if (now - timestamp >= 60_000) reported.delete(key);
    }
    if (reported.size >= 100) {
      const oldest = reported.keys().next().value;
      if (oldest !== undefined) reported.delete(oldest);
    }
    reported.set(signature, now);

    const parsed = clientErrorReportRequestSchema.safeParse({
      message,
      route: window.location.pathname,
      buildId: BUILD_ID,
      ...(stack ? { stack } : {}),
      userAgent: navigator.userAgent.slice(0, 512),
    });
    if (!parsed.success) return;

    void fetch("/api/client-errors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parsed.data),
      credentials: "same-origin",
      cache: "no-store",
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Error reporting must never become another application error.
  }
}
