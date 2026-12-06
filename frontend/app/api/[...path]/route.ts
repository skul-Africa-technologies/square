import { NextRequest } from "next/server";
import {
  gatewayRequestHeaders,
  gatewayRequestUrl,
  gatewayResponseHeaders,
} from "@/lib/api/gateway-proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UPSTREAM_TIMEOUT_MS = 60_000;

type RouteContext = { params: Promise<{ path: string[] }> };

function proxyRequestId(): string {
  return crypto.randomUUID();
}

function proxyLog(level: "debug" | "warn" | "error", reason: string, requestId: string, detail?: string): void {
  const message = `api.proxy reason=${reason} requestId=${requestId}${detail ? ` ${detail}` : ""}`;
  if (level === "error") console.error(message);
  else if (level === "warn") console.warn(message);
  else console.debug(message);
}

async function proxy(request: NextRequest, context: RouteContext): Promise<Response> {
  const requestId = proxyRequestId();
  const isGoogleAuthRoute =
    request.nextUrl.pathname === "/api/auth/google/start" ||
    request.nextUrl.pathname === "/api/auth/google/callback";
  const isDmSendRoute =
    request.nextUrl.pathname.startsWith("/api/dm/conversations/") &&
    request.nextUrl.pathname.endsWith("/messages") &&
    request.method === "POST";
  const isReactionStreamRoute = request.nextUrl.pathname === "/api/reactions/stream";
  const log = (
    level: "debug" | "warn" | "error",
    reason: string,
    detail?: string,
  ) => {
    if (isGoogleAuthRoute || isDmSendRoute || isReactionStreamRoute) {
      proxyLog(level, reason, requestId, detail);
    }
  };
  const gatewayUrl = process.env.GATEWAY_URL;
  if (!gatewayUrl) {
    log("error", "gateway_unconfigured");
    return Response.json(
      { error: { code: "gateway_unconfigured", message: "API server is unavailable" } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  let url: URL;
  let path: string[];
  try {
    ({ path } = await context.params);
    url = gatewayRequestUrl(gatewayUrl, path, request.nextUrl.search);
  } catch {
    log("error", "invalid_gateway_request");
    return Response.json(
      { error: { code: "gateway_unconfigured", message: "API server is unavailable" } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (isGoogleAuthRoute || isDmSendRoute || isReactionStreamRoute) {
    log("debug", "upstream_request", `method=${request.method}`);
  }

  const method = request.method.toUpperCase();
  let body: ArrayBuffer | undefined;
  try {
    body = method === "GET" || method === "HEAD" ? undefined : await request.arrayBuffer();
  } catch {
    log("error", "request_body_unavailable");
    return Response.json(
      { error: { code: "request_unavailable", message: "API request is unavailable" } },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  const trustedOrigin = process.env.NODE_ENV === "development"
    ? process.env.GATEWAY_PROXY_ORIGIN
    : undefined;
  let upstream: Response;
  const isReactionEventStream = path.join("/") === "reactions/stream";
  try {
    upstream = await fetch(url, {
      method,
      headers: gatewayRequestHeaders(request, trustedOrigin, requestId),
      body,
      cache: "no-store",
      redirect: "manual",
      signal: isReactionEventStream
        ? request.signal
        : AbortSignal.any([request.signal, AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)]),
    });
  } catch (error) {
    const reason = error instanceof DOMException && error.name === "TimeoutError"
      ? "gateway_timeout"
      : error instanceof Error && error.name === "AbortError"
        ? "request_aborted"
        : "gateway_unavailable";
    log("error", reason);
    return Response.json(
      { error: { code: reason, message: "API server is unavailable" } },
      { status: reason === "gateway_timeout" ? 504 : 502, headers: { "Cache-Control": "no-store" } },
    );
  }

  const responseRequestId = upstream.headers.get("x-request-id");
  if (upstream.status >= 500) {
    log(
      "error",
      "upstream_error_response",
      `method=${method} route=${path.join("/") || "root"} status=${upstream.status}${responseRequestId ? ` gatewayRequestId=${responseRequestId}` : ""}`,
    );
  } else if (upstream.status >= 400) {
    log(
      "warn",
      "upstream_error_response",
      `method=${method} status=${upstream.status}${responseRequestId ? ` gatewayRequestId=${responseRequestId}` : ""}`,
    );
  } else if (isGoogleAuthRoute || isDmSendRoute || isReactionStreamRoute) {
    log(
      "debug",
      upstream.status >= 300 && upstream.status < 400 ? "upstream_redirect" : "upstream_response",
      `status=${upstream.status}${responseRequestId ? ` gatewayRequestId=${responseRequestId}` : ""}`,
    );
  }

  return new Response(method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: gatewayResponseHeaders(
      upstream,
      method === "GET" && path.join("/") === "meta/client",
    ),
  });
}

export const GET = proxy;
export const HEAD = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
