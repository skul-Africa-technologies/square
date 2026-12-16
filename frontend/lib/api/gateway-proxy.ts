const FORWARDED_REQUEST_HEADERS = [
  "accept",
  "authorization",
  "content-type",
  "cookie",
  "origin",
  "referer",
  "user-agent",
  "x-forwarded-for",
  "x-forwarded-proto",
  "x-request-id",
  "x-square-csrf",
  "x-client-version",
  "x-square-installed",
  "x-file-name",
];

const HOP_BY_HOP_RESPONSE_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

export function gatewayRequestUrl(gatewayUrl: string, path: string[], search: string): URL {
  const base = new URL(gatewayUrl);
  if (!["http:", "https:"].includes(base.protocol) || base.username || base.password) {
    throw new Error("GATEWAY_URL must be an HTTP(S) URL without credentials");
  }
  if (base.pathname !== "/" || base.search || base.hash) {
    throw new Error("GATEWAY_URL must contain only the gateway origin");
  }
  if (path.some((segment) => segment === "." || segment === "..")) {
    throw new Error("Invalid API path");
  }

  const route = path.map((segment) => encodeURIComponent(segment)).join("/");
  const healthPath = route === "healthz" || route === "readyz";
  const upstreamPath = healthPath ? `/${route}` : `/v1/${route}`;
  const url = new URL(upstreamPath, base);
  url.search = search;
  return url;
}

export function gatewayRequestHeaders(
  request: Request,
  trustedOrigin?: string,
  requestId?: string,
): Headers {
  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (trustedOrigin && request.headers.get("origin") === new URL(request.url).origin) {
    const origin = new URL(trustedOrigin);
    if (origin.protocol !== "https:" || origin.origin !== trustedOrigin || origin.username || origin.password) {
      throw new Error("GATEWAY_PROXY_ORIGIN must be an HTTPS origin without a path or credentials");
    }
    headers.set("origin", origin.origin);
  }
  headers.set("x-request-id", requestId ?? headers.get("x-request-id") ?? crypto.randomUUID());
  return headers;
}

export function gatewayResponseHeaders(response: Response, allowPublicCache = false): Headers {
  const headers = new Headers();
  for (const [name, value] of response.headers) {
    if (name.toLowerCase() === "set-cookie" || HOP_BY_HOP_RESPONSE_HEADERS.has(name.toLowerCase())) continue;
    headers.append(name, value);
  }
  for (const cookie of response.headers.getSetCookie()) {
    headers.append("set-cookie", cookie.replace(/;\s*domain=[^;]*/gi, ""));
  }
  if (!allowPublicCache) headers.set("cache-control", "no-store");
  return headers;
}
