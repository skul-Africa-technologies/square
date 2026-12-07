import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const readJson = (name) => JSON.parse(readFileSync(resolve(root, `scripts/parity/${name}.json`), "utf8"));
const frontend = readJson("frontend-contract");
const backend = readJson("backend-contract");
const diff = readJson("diff-report");
const beforeFrontend = readJson("frontend-contract.before");
const beforeBackend = readJson("backend-contract.before");
const beforeDiff = readJson("diff-report.before");
const output = resolve(root, "docs/parity-report.md");

function routePath(value) {
  return value.split("?")[0].replace(/^\/v1(?=\/|$)/, "").replace(/\/+/g, "/") || "/";
}

function canonicalPath(value) {
  return routePath(value).split("/").map((part) => part.startsWith(":") ? ":" : part).join("/");
}

function featureFor(value) {
  const text = value.toLowerCase();
  if (/rank|reputation/.test(text)) return "Ranks";
  if (/auth|signup|login|session|school|email-change/.test(text)) return "Auth and sessions";
  if (/setting|privacy|profile|\/users\/|updateMe|user-card/.test(text)) return "Users, profile and settings";
  if (/reaction/.test(text)) return "Reactions";
  if (/mention/.test(text)) return "Mentions";
  if (/unread|read-cursor|readcursor/.test(text)) return "Unread and sequence counters";
  if (/notification/.test(text)) return "Notifications";
  if (/search/.test(text)) return "Search";
  if (/birthday|discover|home|feed|suggestion/.test(text)) return "Discover, Home and birthdays";
  if (/event|rsvp|check-in/.test(text)) return "Events";
  if (/campaign/.test(text)) return "Campaigns";
  if (/board/.test(text)) return "Boards";
  if (/\/lists?(?:\/|$)|items?|listitems/.test(text)) return "Lists";
  if (/project/.test(text)) return "Projects";
  if (/moderation|report|block|timeout|ban/.test(text)) return "Blocking, reports and moderation";
  if (/upload|media|asset-sign/.test(text)) return "Media";
  if (/conversation|\/dm|presence|typing/.test(text)) return "DMs and presence";
  if (/message|\/posts?|chat/.test(text)) return "Messages";
  if (/community|explore/.test(text)) return "Communities";
  if (/\/me(?:\/|$)|^me\b|user-card/.test(text)) return "Users, profile and settings";
  if (/asset|catalog|guideline/.test(text)) return "Assets";
  if (/health|ready|metrics/.test(text)) return "Health and readiness";
  return "Other";
}

function value(value) {
  if (value === undefined || value === null || value === "") return "—";
  return String(value).replaceAll("|", "\\|").replaceAll("\n", " ").replace(/\s+/g, " ").trim();
}

function endpointKey(method, path) {
  return `${method} ${canonicalPath(path)}`;
}

function frontendStatus(report, backendContract, method, operation, path) {
  const endpoint = `${operation.method} ${path}`;
  if (report.missingBackend.some((item) =>
    item.clientMethod === method.method && endpointKey(operation.method, item.endpoint.replace(/^[A-Z]+ /, "")) === endpointKey(operation.method, path),
  )) return "missing backend";
  if (report.pathMethodMismatch.some((item) =>
    item.clientMethod === method.method && endpointKey(operation.method, item.client.replace(/^[A-Z]+ /, "")) === endpointKey(operation.method, path),
  )) return "path mismatch";
  if (report.authMismatch.some((item) => item.clientMethod === method.method && item.endpoint === endpoint)) return "semantic mismatch";
  if (report.paginationMismatch.some((item) =>
    item.clientMethod === method.method && endpointKey(operation.method, item.endpoint.replace(/^[A-Z]+ /, "")) === endpointKey(operation.method, path),
  )) return "semantic mismatch";
  const exactRoute = backendContract.routes.some((route) =>
    route.method === operation.method && route.paths.some((routePathValue) => canonicalPath(routePathValue) === canonicalPath(path)),
  );
  if (!exactRoute) return "missing backend";
  if (report.shapeMismatch.some((item) =>
    item.clientMethod === method.method && endpointKey(operation.method, item.endpoint.replace(/^[A-Z]+ /, "")) === endpointKey(operation.method, path),
  )) return "shape mismatch";
  if (report.unverifiedShapes.some((item) =>
    item.clientMethod === method.method && endpointKey(operation.method, item.endpoint.replace(/^[A-Z]+ /, "")) === endpointKey(operation.method, path),
  )) return "shape mismatch (schemas unverified)";
  return "OK";
}

function exactRoutes(backendContract, operation, path) {
  return backendContract.routes.filter((route) =>
    route.method === operation.method && route.paths.some((routePathValue) => canonicalPath(routePathValue) === canonicalPath(path)),
  );
}

function backendStatus(report, frontendContract, backendContract, route, path) {
  const exactBefore = backendContract.routes.some((candidate) =>
    candidate.method === route.method && candidate.paths.some((candidatePath) => canonicalPath(candidatePath) === canonicalPath(path)),
  );
  if (!exactBefore) return "Not present";
  if (route.paths.some((candidate) =>
    ["/healthz", "/readyz", "/metrics", "/v1/config", "/v1/_dev/dummy/health"].includes(candidate),
  )) return "OK (operational)";
  const clientStatuses = frontendContract.methods.flatMap((method) =>
    method.operations
      .filter((operation) => operation.transport === "http" && operation.method === route.method)
      .filter((operation) => operation.paths.some((candidate) => canonicalPath(candidate) === canonicalPath(path)))
      .map((operation) => frontendStatus(report, backendContract, method, operation, operation.paths.find((candidate) => canonicalPath(candidate) === canonicalPath(path)))),
  );
  if (report.pathMethodMismatch.some((item) =>
    item.backend?.some((candidate) => endpointKey(route.method, candidate.replace(/^[A-Z]+ /, "")) === endpointKey(route.method, path)),
  )) return "path mismatch";
  if (report.missingFrontend.some((item) => item.endpoint === `${route.method} ${path}` && item.handler === route.handler)) return "missing frontend";
  if (clientStatuses.includes("shape mismatch")) return "shape mismatch";
  if (clientStatuses.includes("shape mismatch (schemas unverified)")) return "shape mismatch (schemas unverified)";
  if (clientStatuses.includes("semantic mismatch")) return "semantic mismatch";
  return "OK";
}

function schemas(method, direction) {
  return method.sharedSchemas
    .filter((entry) => entry.direction === direction)
    .flatMap((entry) => entry.schemas);
}

const clientRows = [];
for (const method of frontend.methods) {
  for (const operation of method.operations) {
    for (const path of operation.paths) {
      const routes = operation.transport === "http" ? exactRoutes(backend, operation, path) : [];
      const backendNames = routes.map((route) => route.handler).join(", ");
      const status = operation.transport === "sse"
        ? (backend.realtime.endpoints.some((endpoint) => canonicalPath(endpoint) === canonicalPath(path)) ? "OK" : "missing backend")
        : frontendStatus(diff, backend, method, operation, path);
      const beforeMethod = beforeFrontend.methods.find((candidate) => candidate.method === method.method);
      const beforeOperation = beforeMethod?.operations.find((candidate) =>
        candidate.transport === operation.transport &&
        candidate.method === operation.method &&
        candidate.paths.some((candidatePath) => canonicalPath(candidatePath) === canonicalPath(path)),
      );
      const beforeStatus = beforeOperation && beforeMethod
        ? frontendStatus(beforeDiff, beforeBackend, beforeMethod, beforeOperation, path)
        : "Not present";
      const requestedChanges = {
        "missing backend": "Backend implements the current typed client contract.",
        "path mismatch": "Align routes without changing the existing UI contract; reuse a backend route only when semantics match.",
        "shape mismatch": "Add/align shared Zod schemas; preserve the frontend UI-facing shape.",
        "shape mismatch (schemas unverified)": "Add shared request/response schemas on both sides before enabling real data.",
        "semantic mismatch": "Resolve the contract behavior; backend remains authoritative for authorization.",
        OK: "No route-level change indicated by this inventory.",
      }[status] ?? "Review route parity.";
      clientRows.push({
        feature: featureFor(`${method.method} ${path}`),
        method: method.method,
        endpoint: `${operation.transport.toUpperCase()} ${operation.method} ${path}`,
        request: method.request.map((item) => `${item.name}${item.optional ? "?" : ""}: ${item.type}`).join("; ") || "—",
        response: method.response,
        schemas: `req: ${schemas(method, "request").join(", ") || "—"}; res: ${schemas(method, "response").join(", ") || "—"}`,
        mock: method.mockBehaviors.join(", ") || "—",
        flag: method.featureFlag,
        proposed: method.proposed ? "yes" : "no",
        backend: backendNames || "—",
        before: beforeStatus,
        status,
        after: status,
        owner: requestedChanges,
      });
    }
  }
}

const internalRows = frontend.internalOperations.flatMap((operation) => operation.paths.map((path) => ({
  operation: "refreshSession",
  endpoint: `${operation.method} ${path}`,
  status: backend.routes.some((route) =>
    route.method === operation.method && route.paths.some((routePathValue) => canonicalPath(routePathValue) === canonicalPath(path)),
  ) ? "OK" : "missing backend",
  before: beforeBackend.routes.some((route) =>
    route.method === operation.method && route.paths.some((routePathValue) => canonicalPath(routePathValue) === canonicalPath(path)),
  ) ? "OK" : "missing backend",
})));

const backendRows = [];
for (const route of backend.routes) {
  for (const path of route.paths) {
    const key = endpointKey(route.method, path);
    const consumers = frontend.methods.flatMap((method) =>
      method.operations
        .filter((operation) => operation.transport === "http" && operation.method === route.method)
        .filter((operation) => operation.paths.some((candidate) => canonicalPath(candidate) === canonicalPath(path)))
        .map((operation) => method.method),
    );
    const missing = diff.missingFrontend.some((item) =>
      item.source === route.source && item.endpoint === `${route.method} ${path}`,
    );
    const pathMismatch = diff.pathMethodMismatch.some((item) =>
      item.backend?.some((candidate) => endpointKey(route.method, candidate.replace(/^[A-Z]+ /, "")) === key),
    );
    const operational = route.paths.some((candidate) =>
      ["/healthz", "/readyz", "/metrics", "/v1/config", "/v1/_dev/dummy/health"].includes(candidate),
    );
    const status = operational ? "OK (operational)"
      : pathMismatch ? "path mismatch"
        : missing ? "missing frontend"
          : backendStatus(diff, frontend, backend, route, path);
    const before = backendStatus(beforeDiff, beforeFrontend, beforeBackend, route, path);
    backendRows.push({
      feature: featureFor(`${route.handler} ${path}`),
      endpoint: `${route.method} ${path}`,
      handler: route.handler,
      owner: route.owningService,
      auth: route.auth,
      guards: route.guards?.join(", ") || "—",
      roles: route.roles?.join(", ") || "—",
      requestSchemas: route.requestSchemas.map((schema) => `${schema.name}${schema.shared ? " (shared)" : " (local)"}`).join(", ") || "—",
      responseSchemas: route.responseSchemas.map((schema) => `${schema.name}${schema.shared ? " (shared)" : " (local)"}`).join(", ") || "—",
      rateLimits: route.rateLimits.map((limit) => limit.expression).join("; ") || "No direct route-handler limiter detected",
      consumers: [...new Set(consumers)].join(", ") || (missing ? "No typed client operation" : "—"),
      before,
      status,
      after: status,
      source: route.source,
    });
  }
}

const features = [...new Set([...clientRows, ...backendRows].map((row) => row.feature))].sort();
const lines = [
  "# Frontend/backend parity report",
  "",
  "## Scope and method",
  "",
  "This is the Phase 1 gap report generated from the current typed frontend client, mock implementation,",
  "shared Zod exports, compiled Nest route metadata, controller source, and realtime event scans.",
  "Code is treated as authoritative over older parity documents. No feature flag was switched as part of",
  "this report. Endpoint rows retain the Phase 1 baseline and compare it with the current audited state.",
  "",
  "Inventory outputs: `scripts/parity/frontend-contract.json`, `scripts/parity/backend-contract.json`,",
  "and `scripts/parity/diff-report.json`. Rebuild the gateway before regenerating the backend inventory.",
  "",
  "`POST /v1/client-errors` is intentionally outside `ApiClient`: the fire-and-forget reporter validates",
  "its payload with `clientErrorReportRequestSchema` and sends it through the first-party API proxy.",
  "",
  "## Current inventory summary",
  "",
  "| Measure | Result |",
  "|---|---:|",
  `| Typed API methods | ${frontend.apiMethodCount} |`,
  `| Internal transport operations | ${frontend.internalOperations.length} |`,
  `| Gateway routes | ${backend.runtime.routeCount} |`,
  `| Non-gateway service packages scanned | ${backend.services.length - 1} |`,
  `| Exact typed-client methods with route matches | ${diff.matched.length} |`,
  `| Client operations missing a backend route | ${diff.missingBackend.length} |`,
  `| Backend routes with no typed-client call | ${diff.missingFrontend.length} |`,
  `| Path/method mismatches | ${diff.pathMethodMismatch.length} |`,
  `| Shared-schema gaps or mismatches | ${diff.shapeMismatch.length} |`,
  `| Matched operation shapes not verifiable from shared schemas | ${diff.unverifiedShapes.length} |`,
  `| Auth mismatches detected | ${diff.authMismatch.length} |`,
  `| Pagination mismatches detected | ${diff.paginationMismatch.length} |`,
  `| Error-envelope mismatches detected | ${diff.errorShapeMismatch.length} |`,
  `| API methods still marked PROPOSED | ${frontend.methods.filter((method) => method.proposed).length} |`,
  "",
  `The only detected mock selector is \`${frontend.mockSelector}\`; the inventory found no per-feature \`USE_MOCK_*\` controls.`,
  "Backend-only routes are listed for awareness, not automatically treated as product requirements; add frontend",
  "calls only when the UI consumes those operations. For response/request shape gaps, the frontend contract",
  "is authoritative for UI-facing fields; backend authorization and privacy rules remain authoritative.",
  "",
  "## Feature status rollup",
  "",
  "| Feature area | Client operations | Exact route matches | Non-OK client statuses | Backend routes | Backend-only routes |",
  "|---|---:|---:|---:|---:|---:|",
];

for (const feature of features) {
  const clients = clientRows.filter((row) => row.feature === feature);
  const routes = backendRows.filter((row) => row.feature === feature);
  const gaps = clients.filter((row) => row.status !== "OK");
  lines.push(`| ${feature} | ${clients.length} | ${clients.filter((row) => row.backend !== "—").length} | ${gaps.length} | ${routes.length} | ${routes.filter((row) => row.status === "missing frontend").length} |`);
}

const backendReadyUiLater = backendRows.filter((row) =>
  row.status === "missing frontend" &&
  /invite|join-request|communities\/:slug$|members\/:userId|timeout|ban|audit|report.*resolve|entries\/:id\/save|assets\/:key/.test(row.endpoint),
);
lines.push(
  "",
  "## Backend ready, UI later",
  "",
  "These backend-only routes are intentionally not frontend work in this phase:",
  "",
  ...backendReadyUiLater.map((row) => `- \`${row.endpoint}\` — ${row.handler}.`),
);

lines.push(
  "",
  "## Frontend operations by feature",
  "",
  "Each endpoint variant is listed separately. `Before` is the initial Phase 1 baseline; `After` is the",
  "current audited state. A `shape mismatch (schemas unverified)` status means shared Zod schemas are absent on one or",
  "both sides, not that runtime JSON was proven incompatible.",
);

for (const feature of features) {
  const rows = clientRows.filter((row) => row.feature === feature);
  if (!rows.length) continue;
  lines.push(
    "",
    `### ${feature}`,
    "",
    "| Client method | Endpoint | Request | Response | Shared schemas (request / response) | Mock behaviors | Flag | PROPOSED | Backend handler | Before (Phase 1) | After (current) | Recommended owner/action |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|",
  );
  for (const row of rows) {
    lines.push(`| ${value(row.method)} | ${value(row.endpoint)} | ${value(row.request)} | ${value(row.response)} | ${value(row.schemas)} | ${value(row.mock)} | ${value(row.flag)} | ${row.proposed} | ${value(row.backend)} | ${value(row.before)} | ${value(row.status)} | ${value(row.owner)} |`);
  }
}

lines.push(
  "",
  "### Internal transport operation",
  "",
  "| Operation | Endpoint | Before (Phase 1) | After (current) |",
  "|---|---|---|---|",
  ...internalRows.map((row) => `| ${row.operation} | ${row.endpoint} | ${row.before} | ${row.status} |`),
  "",
  "## Backend route inventory",
  "",
  "All reflected gateway routes are included, including backend-only routes and operational endpoints.",
  "`No direct route-handler limiter detected` does not prove that downstream services have no rate limit.",
  "",
);

for (const feature of features) {
  const rows = backendRows.filter((row) => row.feature === feature);
  if (!rows.length) continue;
  lines.push(
    `### ${feature}`,
    "",
    "| Endpoint | Handler | Owning service | Auth | Guards | Roles | Request Zod schemas | Response Zod schemas | Rate-limit evidence | Typed client callers | Before (Phase 1) | After (current) | Source |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|",
  );
  for (const row of rows) {
    lines.push(`| ${value(row.endpoint)} | ${value(row.handler)} | ${value(row.owner)} | ${value(row.auth)} | ${value(row.guards)} | ${value(row.roles)} | ${value(row.requestSchemas)} | ${value(row.responseSchemas)} | ${value(row.rateLimits)} | ${value(row.consumers)} | ${value(row.before)} | ${value(row.status)} | ${value(row.source)} |`);
  }
  lines.push("");
}

const frontendEvents = frontend.uiBehaviors.realtimeConsumers;
const backendEvents = backend.realtime.sseEventTypes;
const beforeFrontendEvents = beforeFrontend.uiBehaviors.realtimeConsumers;
const beforeBackendEvents = beforeBackend.realtime.sseEventTypes;
const requiredEvents = [
  "reaction.updated",
  "reaction.resync",
  "message.created",
  "mention.created",
  "unread.updated",
  "rank.updated",
  "presence.updated",
  "typing.updated",
  "dm.created",
  "dm.updated",
];
const discoveredEvents = [...new Set([
  ...Object.keys(frontendEvents).filter((name) => name.includes(".")),
  ...backendEvents,
])];
const eventNames = [...new Set([...requiredEvents, ...discoveredEvents])].sort();
function eventStatus(name, consumers, events) {
  const consumed = Object.keys(consumers).includes(name);
  const emitted = events.includes(name);
  if (consumed && emitted) return "OK";
  if (consumed) return "missing backend";
  if (emitted) return "missing frontend";
  return "semantic mismatch (no consumer or SSE emitter found)";
}

lines.push(
  "## Realtime and event parity",
  "",
  `Frontend SSE/EventSource scan: ${frontend.uiBehaviors.sseEndpoints.length} endpoint expressions. Backend SSE endpoint(s): ${backend.realtime.endpoints.join(", ") || "none"}.`,
  `Backend supports Last-Event-ID resume: ${backend.realtime.supportsLastEventIdResume ? "yes" : "no"}.`,
  "",
  "| Event family | Frontend consumer | Backend SSE event | Before (Phase 1) | After (current) |",
  "|---|---|---|---|---|",
);
for (const event of eventNames) {
  lines.push(`| ${event} | ${frontendEvents[event] ? value(frontendEvents[event].join(", ")) : "Not detected"} | ${backendEvents.includes(event) ? "Yes" : "No"} | ${eventStatus(event, beforeFrontendEvents, beforeBackendEvents)} | ${eventStatus(event, frontendEvents, backendEvents)} |`);
}

lines.push(
  "",
  "Backend outbox events (not equivalent to a frontend SSE event unless explicitly bridged):",
  "",
  "| Outbox event | Payload fields | Source |",
  "|---|---|---|",
  ...backend.realtime.outboxEvents.map((event) =>
    `| ${value(event.name)} | ${value(event.payloadFields.join(", "))} | ${value(event.sources?.join(", ") ?? event.source)} |`,
  ),
  "",
  "### Realtime conclusions",
  "",
  "- Reaction SSE exists and is authenticated; the backend currently advertises `reaction.resync` and `reaction.updated`.",
  "- The required message, mention, unread, rank, presence, typing and DM event families are not all connected end-to-end.",
  "- Last-Event-ID resume is not implemented in the backend inventory.",
  "- No new realtime broadcast or rank-scoring endpoint should be added outside the approved UI requirements.",
  "",
  "## Required semantic checks",
  "",
  "These checks go beyond route-name matching and cover the explicit invariants in the parity task.",
  "",
  "| Area | Before (Phase 1) | After (current) | Evidence from current code | Required follow-up |",
  "|---|---|---|---|---|",
  "| Reaction cardinality and replacement | OK | OK | `MAX_REACTIONS_PER_USER_PER_MESSAGE=1`; chat/DM unique `(message_id,user_id)` constraints; PUT upserts one row and DELETE passes `null` to remove it. | Preserve and keep contract-tested. |",
  "| Aggregated reaction chips | OK | OK | Writes return parsed `{ reactions: [{ emoji, count, me }] }`; service recomputes aggregate counts. | Add/retain real-service contract coverage. |",
  "| Emoji normalization | semantic mismatch | OK | `ReactionsService` normalizes emoji at the write boundary before validation and persistence. | Keep normalization shared and retain write-boundary tests for variation selectors, skin tones and ZWJ sequences. |",
  "| Mention unread rule | OK | OK | `/me/unread` counts distinct unseen mentions only for non-self messages beyond the read cursor; shared schemas enforce `mentions <= unread`. | Keep tests for read cursor, own messages, and seen mentions. |",
  "| Mention cap and full autocomplete | semantic mismatch | partial | `MAX_MENTIONS=5` and asset/DM mentionable-member routes exist, but message parsing currently truncates excess mentions instead of rejecting the input; full visibility/block coverage remains unverified. | Reject messages exceeding five distinct mentions and retain visibility/block tests for mentionable-member results. |",
  "| Public rank summary privacy/shape | semantic mismatch | semantic mismatch | `userSchema.rank`, `reactionUserSchema.rank`, and `mentionableMemberSchema.rank` are optional; message responses add `authorRank` instead of a public user-summary `rank`. Summary builders do not include XP. | Make the public `rank` key required and consistent; keep XP/progress out of public summaries. |",
  "| Rank freshness | semantic mismatch | semantic mismatch | No `rank.updated` SSE event is detected; backend reaction stream is the only inventoried SSE event family. | Add the signed-in owner's rank-up refresh mechanism without broadcasting rank progress to other users. |",
  "| DM policy and blocking | semantic mismatch | partial | DM create and send call `assertDmAllowed`, which checks both-direction blocks and the recipient's current policy (`everyone`, `shared`, `none`) on each operation; the requested policy matrix and policy-change tests are not yet present. | Add service-level tests for every policy, one-sided blocks and policy changes during an existing conversation. |",
  "| Settings contract | semantic mismatch | OK | Shared `userSettingsSchema` validates GET/PATCH responses; `userSettingsUpdateSchema` validates PATCH input. `dmPolicy=communities` maps to the backend `shared` privacy value; online, birthday, community visibility, and notification preferences persist in the profile row. | Keep schema and persistence contract-tested. |",
  "| Birthday privacy and discovery | missing backend | partial | `/discover` returns only today's `birthday_opt_in` and `discoverable` members, excludes either-direction blocks, and public profile summaries derive `birthdayToday` only when opt-in is enabled; database migration verification remains outstanding. | Run migration-backed tests for birthday privacy and public-profile output. |",
  "| Search visibility | missing backend | partial | `/search`, `/search/suggested`, and `/discover` filter `discoverable=false` profiles and either-direction blocks; community search remains public-only. The new settings API field has no visual toggle, preserving the existing UI. | Run migration-backed contract/privacy tests; add a UI toggle only in a separately approved visual change. |",
  "| Service rate limits | needs verification | partial | Rate limits are applied to chat/DM sends, posts, board items, events/RSVP, reactions, search/suggestions, mentionable lookups, upload signing, feedback, community joins and discover dismissal; `ApiExceptionFilter` emits `Retry-After`. Controller tests cover post/join denial, but the full matrix is not service-tested. | Add effective-limiter tests for every listed operation and verify the friendly client message. |",
  "",
  "No user decision blocks the next phase; the frontend contract is the default for UI shapes, while backend security/privacy rules take precedence.",
  "",
  "## Gap ownership and implementation defaults",
  "",
  "| Gap | Default owner/action |",
  "|---|---|",
  "| Client operation has no backend route | Backend adds the endpoint needed by the UI and follows shared request/response schemas.",
  "| Backend route has no typed-client caller | Do not add a UI call unless a live UI consumer is identified; retain backend security rules.",
  "| Path/method mismatch | Preserve the typed UI contract unless an existing backend route is demonstrably semantically equivalent; otherwise provide a compatibility route.",
  "| Request/response shape mismatch or missing schemas | Share the Zod schema and make backend output/input match the frontend UI contract; do not expose rank progress or private data.",
  "| Authorization/privacy mismatch | Backend security rules win; adapt the UI contract only where necessary and document the impact.",
  "| Semantic mismatch or absent event family | Implement only behavior consumed by the UI; no user decision is currently required by this inventory.",
  "",
  "This report retains the initial Phase 1 endpoint baseline and shows the current status after subsequent implementation steps.",
  "",
);

writeFileSync(output, `${lines.join("\n")}\n`);
console.log(`Wrote ${output.replace(`${root}/`, "")} (${clientRows.length} client operations; ${backendRows.length} backend route variants).`);
