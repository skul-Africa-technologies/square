import { NextRequest } from "next/server";
import {
  gatewayRequestHeaders,
  gatewayRequestUrl,
  gatewayResponseHeaders,
} from "@/lib/api/gateway-proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UPSTREAM_TIMEOUT_MS = 60_000;
// Bound the request body held in memory. The largest client upload is 20 MB
// (post media); 25 MB gives headroom without letting a body grow without limit.
const MAX_REQUEST_BODY_BYTES = 25 * 1024 * 1024;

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
  const isCommunityMediaRoute =
    request.method === "POST" &&
    /^\/api\/communities\/[^/]+\/media\/(icon|banner)$/.test(request.nextUrl.pathname);
  const log = (
    level: "debug" | "warn" | "error",
    reason: string,
    detail?: string,
  ) => {
    if (isGoogleAuthRoute || isDmSendRoute || isReactionStreamRoute || isCommunityMediaRoute) {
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

  if (isGoogleAuthRoute || isDmSendRoute || isReactionStreamRoute || isCommunityMediaRoute) {
    log("debug", "upstream_request", `method=${request.method}`);
  }

  const method = request.method.toUpperCase();
  const declaredLength = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BODY_BYTES) {
    log("error", "request_body_too_large");
    return Response.json(
      { error: { code: "request_too_large", message: "API request is too large" } },
      { status: 413, headers: { "Cache-Control": "no-store" } },
    );
  }
  let body: ArrayBuffer | undefined;
  try {
    body = method === "GET" || method === "HEAD" ? undefined : await request.arrayBuffer();
    if (body && body.byteLength > MAX_REQUEST_BODY_BYTES) {
      log("error", "request_body_too_large");
      return Response.json(
        { error: { code: "request_too_large", message: "API request is too large" } },
        { status: 413, headers: { "Cache-Control": "no-store" } },
      );
    }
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
  const isMeEventStream = path.join("/") === "me/stream";
  const sendUpstream = () => fetch(url, {
    method,
    headers: gatewayRequestHeaders(request, trustedOrigin, requestId),
    body,
    cache: "no-store",
    redirect: "manual",
    signal: isReactionEventStream || isMeEventStream
      ? request.signal
      : AbortSignal.any([request.signal, AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)]),
  });
  const isJsonResponse = (response: Response) =>
    (response.headers.get("content-type") ?? "").toLowerCase().includes("json");
  try {
    upstream = await sendUpstream();
    if (
      isCommunityMediaRoute &&
      (upstream.status === 502 || upstream.status === 503) &&
      !isJsonResponse(upstream)
    ) {
      log("warn", "upstream_retry", `status=${upstream.status}`);
      if (upstream.body) await upstream.body.cancel().catch(() => {});
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      upstream = await sendUpstream();
    }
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

  if (isCommunityMediaRoute && upstream.status >= 500 && !isJsonResponse(upstream)) {
    log("error", "upstream_unavailable", `status=${upstream.status}`);
    if (upstream.body) await upstream.body.cancel().catch(() => {});
    return Response.json(
      {
        error: { code: "gateway_unavailable", message: "API server is unavailable", field: null, requestId },
      },
      { status: 502, headers: { "Cache-Control": "no-store" } },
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
  } else if (isGoogleAuthRoute || isDmSendRoute || isReactionStreamRoute || isCommunityMediaRoute) {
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
