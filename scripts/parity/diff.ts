import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

type ContractMethod = {
  method: string;
  request: Array<{ name: string; type: string; optional: boolean }>;
  response: string;
  operations: Array<{
    transport: "http" | "sse";
    method: string;
    paths: string[];
    hasBody?: boolean;
    queryParameters?: string[];
  }>;
  sharedSchemas: Array<{ schemas: string[]; direction: "request" | "response" | "event" | "unknown" }>;
};

type BackendRoute = {
  method: string;
  paths: string[];
  handler: string;
  auth: string;
  requestParameters: Array<{ name: string; decorators: Array<{ name: string; argument?: string }> }>;
  requestSchemas: Array<{ name: string; direction: string; shared: boolean; input: string; fields: string[] }>;
  responseSchemas: Array<{ name: string; direction: string; shared: boolean; input: string; fields: string[] }>;
  owningService: string;
  controller: string;
  source: string;
};

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const frontend = JSON.parse(readFileSync(resolve(root, "scripts/parity/frontend-contract.json"), "utf8"));
const backend = JSON.parse(readFileSync(resolve(root, "scripts/parity/backend-contract.json"), "utf8"));

function routePath(value: string) {
  return value.split("?")[0].replace(/^\/v1(?=\/|$)/, "").replace(/\/+/g, "/") || "/";
}

function canonicalPath(value: string) {
  return routePath(value).split("/").map((segment) => segment.startsWith(":") ? ":" : segment).join("/");
}

function isOperational(route: BackendRoute) {
  return route.paths.some((path) =>
    ["/healthz", "/readyz", "/metrics", "/v1/config", "/v1/_dev/dummy/health"].includes(path),
  );
}

const routeEntries = (backend.routes as BackendRoute[]).flatMap((route) =>
  route.paths.map((path) => ({ route, path, key: `${route.method} ${canonicalPath(path)}` })),
);
const frontendMethods = frontend.methods as ContractMethod[];
const matchedBackendKeys = new Set<string>();
const matched = new Map<string, Set<BackendRoute>>();
const missingBackend: Array<Record<string, unknown>> = [];
const pathMethodMismatch: Array<Record<string, unknown>> = [];
const shapeMismatch: Array<Record<string, unknown>> = [];
const unverifiedShapes: Array<Record<string, unknown>> = [];
const authMismatch: Array<Record<string, unknown>> = [];
const paginationMismatch: Array<Record<string, unknown>> = [];

const handlerHints: Record<string, RegExp> = {
  listConversations: /list.*(?:dm|conversation)/i,
  getOrCreateConversation: /(?:create|start).*conversation/i,
  getConversation: /conversation/i,
  listMessages: /messages?/i,
  sendMessage: /send.*message/i,
  deleteMessage: /delete.*message/i,
  getCampaign: /^getCampaign$/i,
  markRead: /(?:mark.*read|readDm|chatRead)/i,
  updatePrivacy: /settings/i,
  getAssetCatalog: /catalog/i,
  listCommunityAssets: /communityAssets|listAssets/i,
};

const publicMethods = new Set([
  "googleStart", "googleCallback", "getClientVersion", "requestCode", "verifyCode", "signup", "usernameAvailable", "listSchools",
  "exploreCommunities", "getCommunity", "getProfile", "getProfileProjects",
  "getProfileActivity", "getProfileBadges", "sharedCommunities", "getPublicRank", "refreshSession",
  "previewCommunityInvite",
]);

function schemas(method: ContractMethod, direction: "request" | "response") {
  return [...new Set(method.sharedSchemas
    .filter((entry) => entry.direction === direction)
    .flatMap((entry) => entry.schemas)
    .filter((name) => direction !== "request" || !/(Path|Params|Scope)Schema$/.test(name)))];
}

function backendSchemas(route: BackendRoute, direction: "request" | "response") {
  return [...new Set((direction === "request" ? route.requestSchemas : route.responseSchemas)
    .filter((schema) => schema.shared)
    .filter((schema) => direction !== "request" || !/(Path|Params|Scope)Schema$/.test(schema.name))
    .map((schema) => schema.name))];
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${key}:${stable(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

for (const method of frontendMethods) {
  for (const operation of method.operations.filter((entry) => entry.transport === "http")) {
    for (const path of operation.paths) {
      const key = `${operation.method} ${canonicalPath(path)}`;
      const exact = routeEntries.filter((entry) => entry.key === key);
      if (exact.length === 0) {
        const samePath = routeEntries.filter((entry) => canonicalPath(entry.path) === canonicalPath(path));
        if (samePath.length) {
          pathMethodMismatch.push({
            clientMethod: method.method,
            client: `${operation.method} ${path}`,
            backend: samePath.map(({ route, path: backendPath }) => `${route.method} ${backendPath}`),
          });
          continue;
        }
        const hint = handlerHints[method.method];
        const similar = routeEntries.filter(({ route }) =>
          route.handler === method.method || Boolean(hint?.test(route.handler)),
        );
        if (similar.length) {
          pathMethodMismatch.push({
            clientMethod: method.method,
            client: `${operation.method} ${path}`,
            backend: similar.map(({ route, path: backendPath }) => `${route.method} ${backendPath}`),
          });
        } else {
          missingBackend.push({ clientMethod: method.method, endpoint: `${operation.method} ${path}` });
        }
        continue;
      }

      const routes = [...new Set(exact.map((entry) => entry.route))];
      matched.set(method.method, new Set([...(matched.get(method.method) ?? []), ...routes]));
      for (const entry of exact) matchedBackendKeys.add(entry.key);

      for (const route of routes) {
        const expectedAuth = publicMethods.has(method.method) ? "public" : "authenticated cookie session";
        if (route.auth !== expectedAuth) {
          authMismatch.push({
            clientMethod: method.method,
            endpoint: `${operation.method} ${path}`,
            expectedAuth,
            backendAuth: route.auth,
          });
        }

        for (const direction of ["request", "response"] as const) {
          if (
            direction === "request" &&
            operation.hasBody !== true &&
            (operation.queryParameters ?? []).length === 0
          ) continue;
          const clientRefs = schemas(method, direction);
          const backendRefs = backendSchemas(route, direction);
          const schemaExpected = direction === "request"
            ? operation.hasBody === true
            : !/Promise<\s*void\s*>|:\s*void\b/.test(method.response);
          if (!clientRefs.length && !backendRefs.length && !schemaExpected) continue;
          if (clientRefs.length && backendRefs.length) {
            const clientShapes = clientRefs.map((name) => frontend.sharedSchemas[name]).filter(Boolean).map(stable).sort();
            const backendShapes = backendRefs.map((name) => backend.sharedSchemas?.[name]).filter(Boolean).map(stable).sort();
            if (stable(clientShapes) !== stable(backendShapes)) {
              shapeMismatch.push({
                clientMethod: method.method,
                direction,
                endpoint: `${operation.method} ${path}`,
                clientSchemas: clientRefs,
                backendSchemas: backendRefs,
              });
            }
          } else if (clientRefs.length || backendRefs.length) {
            shapeMismatch.push({
              clientMethod: method.method,
              direction,
              endpoint: `${operation.method} ${path}`,
              clientSchemas: clientRefs,
              backendSchemas: backendRefs,
              reason: "Only one side has a shared Zod schema.",
            });
          } else {
            unverifiedShapes.push({
              clientMethod: method.method,
              direction,
              endpoint: `${operation.method} ${path}`,
              reason: "Neither side exposes a shared Zod schema for structural comparison.",
            });
          }
        }

        const usesDynamicQueryObject = operation.paths.some((candidate) => candidate.includes("{query}"));
        const expectedQuery = (operation.queryParameters ?? []).filter((name) =>
          usesDynamicQueryObject || operation.paths.some((candidate) =>
            new RegExp(`[?&]${name}=([^&]*)`).exec(candidate)?.[1]?.startsWith(":") ||
            new RegExp(`[?&]${name}=([^&]*)`).exec(candidate)?.[1]?.startsWith("{"),
          ),
        );
        const backendQuery = route.requestParameters.flatMap((parameter) =>
          parameter.decorators
            .filter((decorator) => decorator.name.endsWith("Query"))
            .map((decorator) => decorator.argument ?? parameter.name),
        );
        const unqualifiedQuery = new Set(backendQuery.filter((name) =>
          route.requestParameters.some((parameter) =>
            parameter.name === name && parameter.decorators.some((decorator) => decorator.name.endsWith("Query") && !decorator.argument),
          ),
        ));
        for (const schema of route.requestSchemas) {
          if (unqualifiedQuery.has(schema.input)) backendQuery.push(...schema.fields);
        }
        const unsupportedQuery = expectedQuery.filter((name) => !backendQuery.includes(name));
        if (unsupportedQuery.length) {
          paginationMismatch.push({
            clientMethod: method.method,
            endpoint: `${operation.method} ${path}`,
            clientQueryParameters: expectedQuery,
            backendQueryParameters: backendQuery,
            unsupportedQuery,
          });
        }
        const expectsCursor = /Paginated|nextCursor/.test(method.response) || expectedQuery.some((name) => ["cursor", "after"].includes(name));
        if (expectsCursor && !backendQuery.some((name) => ["cursor", "after", "before"].includes(name))) {
          paginationMismatch.push({
            clientMethod: method.method,
            endpoint: `${operation.method} ${path}`,
            reason: "Client expects cursor/keyset pagination but backend route has no cursor query parameter.",
          });
        }
      }
    }
  }
}

for (const operation of frontend.internalOperations as ContractMethod["operations"][number][]) {
  for (const path of operation.paths) {
    const key = `${operation.method} ${canonicalPath(path)}`;
    const exact = routeEntries.filter((entry) => entry.key === key);
    if (exact.length) {
      for (const entry of exact) matchedBackendKeys.add(entry.key);
      for (const entry of exact) {
        if (entry.route.auth !== "public") {
          authMismatch.push({ clientMethod: "refreshSession", endpoint: `${operation.method} ${path}`, expectedAuth: "public", backendAuth: entry.route.auth });
        }
      }
    } else {
      missingBackend.push({ clientMethod: "refreshSession", endpoint: `${operation.method} ${path}` });
    }
  }
}

const missingFrontend = routeEntries
  .filter((entry) => !matchedBackendKeys.has(entry.key))
  .filter((entry) => !isOperational(entry.route))
  .map(({ route, path }) => ({ endpoint: `${route.method} ${path}`, handler: route.handler, source: route.source }));

const errorShapeMismatch = frontend.errorEnvelope?.fields?.code === "string" &&
  backend.errorEnvelope?.shape?.error?.code === "string" &&
  frontend.errorEnvelope?.fields?.message === "string" &&
  backend.errorEnvelope?.shape?.error?.message === "string"
  ? []
  : [{
    frontend: frontend.errorEnvelope ?? "no typed error envelope",
    backend: backend.errorEnvelope ?? "no typed error envelope",
  }];

const report = {
  matched: [...matched.entries()].map(([clientMethod, routes]) => ({
    clientMethod,
    endpoints: [...routes].flatMap((route) => route.paths.map((path) => `${route.method} ${path}`)),
  })),
  matchedInternalOperations: frontend.internalOperations.flatMap((operation: ContractMethod["operations"][number]) =>
    operation.paths.flatMap((path) => {
      const key = `${operation.method} ${canonicalPath(path)}`;
      return routeEntries.filter((entry) => entry.key === key).map((entry) => ({
        operation: "refreshSession",
        endpoint: `${operation.method} ${entry.path}`,
      }));
    }),
  ),
  missingBackend,
  missingFrontend,
  pathMethodMismatch,
  shapeMismatch,
  authMismatch,
  paginationMismatch,
  errorShapeMismatch,
  unverifiedShapes,
  realtime: {
    frontendConsumers: frontend.uiBehaviors.realtimeConsumers,
    backendEvents: backend.realtime,
  },
};

const mismatchLists = {
  missingBackend,
  missingFrontend,
  pathMethodMismatch,
  shapeMismatch,
  authMismatch,
  paginationMismatch,
  errorShapeMismatch,
};
function issueKey(category: string, item: Record<string, unknown>) {
  if (category === "missingFrontend") {
    return stable({ endpoint: item.endpoint, handler: item.handler });
  }
  return stable(item);
}

console.log("API parity diff");
console.log(JSON.stringify({
  frontendMethods: frontend.apiMethodCount,
  backendRoutes: backend.runtime.routeCount,
  matchedClientMethods: report.matched.length,
  matchedInternalOperations: report.matchedInternalOperations.length,
  missingBackend: missingBackend.length,
  missingFrontend: missingFrontend.length,
  pathMethodMismatch: pathMethodMismatch.length,
  shapeMismatch: shapeMismatch.length,
  authMismatch: authMismatch.length,
  paginationMismatch: paginationMismatch.length,
  errorShapeMismatch: errorShapeMismatch.length,
  unverifiedShapes: unverifiedShapes.length,
}, null, 2));
console.log(`Matched client methods: ${report.matched.map((entry) => entry.clientMethod).join(", ") || "none"}`);
for (const [name, items] of Object.entries({
  "Missing in backend": missingBackend,
  "Missing in frontend": missingFrontend,
  "Path/method mismatch": pathMethodMismatch,
  "Request/response shape mismatch": shapeMismatch,
  "Auth mismatch": authMismatch,
  "Pagination mismatch": paginationMismatch,
  "Error shape mismatch": errorShapeMismatch,
})) {
  console.log(`\n${name} (${items.length})`);
  for (const item of items.slice(0, 12)) console.log(`- ${JSON.stringify(item)}`);
  if (items.length > 12) console.log(`- ... ${items.length - 12} more; see scripts/parity/diff-report.json`);
}

const output = resolve(root, "scripts/parity/diff-report.json");
writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`);
if (process.argv.includes("--check-baseline")) {
  const baselinePath = resolve(root, "scripts/parity/baseline.json");
  const baselineFile = JSON.parse(readFileSync(baselinePath, "utf8")) as { accepted: Record<string, string[]> };
  const baseline = baselineFile.accepted;
  const newIssues = Object.entries(mismatchLists).flatMap(([category, items]) => {
    const accepted = new Set(baseline[category] ?? []);
    return items
      .filter((item) => !accepted.has(issueKey(category, item)))
      .map((item) => ({ category, issue: item }));
  });
  console.log(newIssues.length
    ? `\nFound ${newIssues.length} mismatch(es) not present in scripts/parity/baseline.json.`
    : "\nNo new mismatches beyond the reviewed baseline.");
  for (const item of newIssues.slice(0, 20)) console.log(`- ${JSON.stringify(item)}`);
  if (newIssues.length) process.exitCode = 1;
} else if (!process.argv.includes("--report-only") && Object.values(mismatchLists).some((items) => items.length > 0)) {
  process.exitCode = 1;
}
