import { clientErrorReportRequestSchema } from "@square/shared";

const BUILD_ID = process.env.NEXT_PUBLIC_APP_VERSION || "unknown";
const reported = new Set<string>();

function safeMessage(error: unknown): string {
  const message = error instanceof Error
    ? error.message || error.name
    : typeof error === "string"
      ? error
      : "Unhandled client error";
  return message
    .replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/\b[\w.%+-]+@[\w.-]+\.[A-Z]{2,}\b/gi, "[email]")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi, "[id]")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .trim()
    .slice(0, 1_000);
}

export function reportClientError(error: unknown): void {
  if (typeof window === "undefined") return;
  const parsed = clientErrorReportRequestSchema.safeParse({
    message: safeMessage(error),
    route: window.location.pathname,
    buildId: BUILD_ID,
    userAgent: navigator.userAgent.slice(0, 512),
  });
  if (!parsed.success) {
    console.warn("Client error report was invalid and was not sent.");
    return;
  }

  const signature = `${parsed.data.buildId}:${parsed.data.route}:${parsed.data.message}`;
  if (reported.has(signature)) return;
  if (reported.size >= 100) reported.clear();
  reported.add(signature);

  void fetch("/api/client-errors", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(parsed.data),
    credentials: "same-origin",
    cache: "no-store",
    keepalive: true,
  }).then((response) => {
    if (!response.ok && response.status !== 429) {
      console.warn(`Client error report was rejected (${response.status}).`);
    }
  }).catch(() => {
    console.warn("Could not send the first-party client error report.");
  });
}
