import { NextRequest } from "next/server";
import {
  gatewayRequestHeaders,
  gatewayRequestUrl,
  gatewayResponseHeaders,
} from "@/lib/api/gateway-proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ path: string[] }> };

async function proxy(request: NextRequest, context: RouteContext): Promise<Response> {
  const gatewayUrl = process.env.GATEWAY_URL;
  if (!gatewayUrl) {
    return Response.json(
      { error: { code: "gateway_unconfigured", message: "API server is unavailable" } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  let url: URL;
  try {
    const { path } = await context.params;
    url = gatewayRequestUrl(gatewayUrl, path, request.nextUrl.search);
  } catch {
    return Response.json(
      { error: { code: "gateway_unconfigured", message: "API server is unavailable" } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const method = request.method.toUpperCase();
  const body = method === "GET" || method === "HEAD" ? undefined : await request.arrayBuffer();
  const trustedOrigin = process.env.NODE_ENV === "development"
    ? process.env.GATEWAY_PROXY_ORIGIN
    : undefined;
  let upstream: Response;
  try {
    upstream = await fetch(url, {
      method,
      headers: gatewayRequestHeaders(request, trustedOrigin),
      body,
      cache: "no-store",
      redirect: "manual",
      signal: request.signal,
    });
  } catch {
    return Response.json(
      { error: { code: "gateway_unavailable", message: "API server is unavailable" } },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }

  return new Response(method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: gatewayResponseHeaders(
      upstream,
      method === "GET" && (await context.params).path.join("/") === "meta/client",
    ),
  });
}

export const GET = proxy;
export const HEAD = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
