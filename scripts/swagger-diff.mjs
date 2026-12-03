import { readFile, writeFile } from "node:fs/promises";

const spec = JSON.parse(await readFile("docs/openapi.json", "utf8"));
const contract = JSON.parse(await readFile("scripts/parity/frontend-contract.json", "utf8"));
const httpMethods = new Set(["get", "post", "put", "patch", "delete"]);

function routeKey(path) {
  return path
    .split("?")[0]
    .replace(/^\/v1(?=\/|$)/, "")
    .replace(/:[^/]+/g, "{}")
    .replace(/\{[^}]+\}/g, "{}");
}

const specOperations = Object.entries(spec.paths ?? {}).flatMap(([path, methods]) =>
  Object.entries(methods)
    .filter(([method]) => httpMethods.has(method))
    .map(([method, operation]) => ({
      path,
      method: method.toUpperCase(),
      operation,
      key: `${method.toUpperCase()} ${routeKey(path)}`,
    })),
);
const specByKey = new Map(specOperations.map((operation) => [operation.key, operation]));
const clientOperations = contract.methods.flatMap((method) =>
  method.operations.map((operation) => {
    const endpoints = [...new Set(operation.paths.map((path) => path.split("?")[0]))];
    const matches = endpoints
      .map((path) => specByKey.get(`${operation.method} ${routeKey(path)}`))
      .filter(Boolean);
    const shared = method.sharedSchemas ?? [];
    const requestSchemas = shared
      .filter((entry) => entry.direction === "request")
      .flatMap((entry) => entry.schemas);
    const responseSchemas = shared
      .filter((entry) => entry.direction === "response")
      .flatMap((entry) => entry.schemas);
    const expectedQuery = new Set(operation.queryParameters ?? []);
    const documentedQuery = new Set(matches.flatMap(({ operation: documented }) =>
      (documented.parameters ?? [])
        .filter((parameter) => parameter.in === "query")
        .map((parameter) => parameter.name),
    ));
    const queryMismatch = [...expectedQuery].some((parameter) => !documentedQuery.has(parameter))
      || [...documentedQuery].some((parameter) => !expectedQuery.has(parameter));
    const requestMissing = operation.hasBody && !matches.some(({ operation: documented }) => documented.requestBody);
    const responseMissing = !matches.some(({ operation: documented }) =>
      Object.values(documented.responses ?? {}).some((response) =>
        Object.values(response.content ?? {}).some((content) => content.schema),
      ),
    );

    return {
      name: method.method,
      transport: operation.transport,
      method: operation.method,
      endpoints: endpoints.map((path) => path.startsWith("/v1/") ? path : `/v1${path}`),
      matches,
      hasBody: operation.hasBody,
      requestSchemas,
      responseSchemas,
      requestStatus: matches.length === 0
        ? "MISSING IN SPEC"
        : requestMissing
          ? "MISSING IN SPEC"
          : queryMismatch
            ? "FIELD MISMATCH"
            : "OK",
      responseStatus: matches.length === 0 || responseMissing ? "MISSING IN SPEC" : "OK",
    };
  }),
);
const matchedKeys = new Set(clientOperations.flatMap(({ matches }) => matches.map(({ key }) => key)));
const unusedOperations = specOperations.filter(({ key }) => !matchedKeys.has(key));
const clientBodyOperations = clientOperations.filter(({ hasBody }) => hasBody);
const documentedClientBodies = clientBodyOperations.filter(({ matches }) =>
  matches.some(({ operation }) => operation.requestBody),
).length;
const responseOperations = specOperations.filter(({ operation }) =>
  Object.values(operation.responses ?? {}).some((response) =>
    Object.values(response.content ?? {}).some((content) => content.schema),
  ),
).length;
const streamTicket = specOperations.some(({ path, method }) =>
  path === "/v1/stream/ticket" && method === "POST",
);

const lines = [
  "# Swagger contract diff",
  "",
  `Snapshot: \`docs/openapi.json\`, fetched from the live gateway at https://square-gateway.onrender.com/docs/openapi.json (Swagger UI: https://square-gateway.onrender.com/docs).`,
  "",
  `- OpenAPI version: ${spec.openapi ?? "unknown"}`,
  `- Published paths / operations: ${Object.keys(spec.paths ?? {}).length} / ${specOperations.length}`,
  `- Typed client methods / HTTP or SSE operations: ${contract.apiMethodCount} / ${clientOperations.length}`,
  `- Client operations with a matching route and method: ${clientOperations.filter(({ matches }) => matches.length > 0).length} / ${clientOperations.length}`,
  `- Client operations that send JSON bodies / with a documented request body: ${clientBodyOperations.length} / ${documentedClientBodies}`,
  `- Operations with a documented response schema: ${responseOperations} / ${specOperations.length}`,
  "",
  "## Typed client operations",
  "",
  "| Client method | Endpoint(s) | Request match | Shared request schema(s) | Response match | Shared response schema(s) |",
  "|---|---|---|---|---|---|",
  ...clientOperations.map((entry) =>
    `| \`${entry.name}\` | ${entry.endpoints.map((endpoint) => `\`${entry.method} ${endpoint}\``).join("<br>")} | ${entry.requestStatus} | ${entry.requestSchemas.length ? entry.requestSchemas.map((name) => `\`${name}\``).join(", ") : "—"} | ${entry.responseStatus} | ${entry.responseSchemas.length ? entry.responseSchemas.map((name) => `\`${name}\``).join(", ") : "—"} |`,
  ),
  "",
  "## Published operations not used by the typed client",
  "",
  "| Endpoint | Operation ID |",
  "|---|---|",
  ...unusedOperations.map(({ path, method, operation }) =>
    `| \`${method} ${path}\` | \`${operation.operationId ?? "unnamed"}\` |`,
  ),
  "",
  "## Backend contract gaps",
  "",
  "- The live document publishes no component schemas and no response-content schemas. All typed-client response shapes therefore remain unverified against Swagger; the shared Zod schema names above are client-side evidence, not a substitute for published response schemas.",
  `- The typed client sends JSON bodies for ${clientBodyOperations.length} operations; ${clientBodyOperations.length - documentedClientBodies} have no documented request-body schema.`,
  `- The single-use cross-site stream ticket endpoint is ${streamTicket ? "present" : "missing"}. Per the integration requirements, use unread polling every 30 seconds until that endpoint is published.`,
  "- Do not enable a real-API feature until its request and response contract is published and validated.",
  "",
];

await writeFile("docs/swagger-diff.md", lines.join("\n"));
