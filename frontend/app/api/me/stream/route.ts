import { NextRequest, NextResponse } from "next/server";
import { gatewayRequestHeaders, gatewayResponseHeaders } from "@/lib/api/gateway-proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const gatewayUrl = process.env.GATEWAY_URL;
  if (!gatewayUrl) {
    return NextResponse.json({ error: { code: "gateway_unconfigured", message: "API server is unavailable" } }, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }

  let upstream: Response;
  try {
    upstream = await fetch(new URL("/v1/stream", gatewayUrl), {
      method: "GET",
      headers: gatewayRequestHeaders(request, undefined, crypto.randomUUID()),
      cache: "no-store",
      redirect: "manual",
      signal: request.signal,
    });
  } catch {
    return NextResponse.json({ error: { code: "gateway_unavailable", message: "API server is unavailable" } }, {
      status: 502,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const headers = gatewayResponseHeaders(upstream);
  headers.set("Content-Type", "text/event-stream; charset=utf-8");
  headers.set("Cache-Control", "no-cache, no-store, no-transform");
  headers.set("Connection", "keep-alive");
  headers.set("X-Accel-Buffering", "no");
  return new NextResponse(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers,
  });
}
