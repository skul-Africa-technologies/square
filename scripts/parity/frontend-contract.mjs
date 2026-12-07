import { createRequire } from "node:module";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(resolve(root, "frontend/package.json"));
const ts = require("typescript");
const sharedRuntime = require("@square/shared");
const apiTypesPath = resolve(root, "frontend/lib/api/types.ts");
const realPath = resolve(root, "frontend/lib/api/real.ts");
const mockPath = resolve(root, "frontend/lib/api/mock.ts");

function parse(path, text) {
  return ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

function findVariable(source, name) {
  let result;
  function visit(node) {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === name
    ) result = node.initializer;
    if (!result) ts.forEachChild(node, visit);
  }
  visit(source);
  return result;
}

function propertyMap(object) {
  return new Map((object?.properties ?? [])
    .filter((property) => ts.isPropertyAssignment(property) || ts.isMethodDeclaration(property))
    .filter((property) => ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))
    .map((property) => [property.name.text, ts.isMethodDeclaration(property) ? property.body : property.initializer]));
}

function collectLocalVariables(node) {
  const variables = new Map();
  function visit(current) {
    if (ts.isVariableDeclaration(current) && ts.isIdentifier(current.name) && current.initializer) {
      variables.set(current.name.text, current.initializer);
    }
    ts.forEachChild(current, visit);
  }
  visit(node);
  return variables;
}

function combine(left, right) {
  return left.flatMap((leftPart) => right.map((rightPart) => `${leftPart}${rightPart}`));
}

function expressionVariants(node, variables, resolving = new Set()) {
  if (!node) return [""];
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
  if (ts.isTemplateExpression(node)) {
    let values = [node.head.text];
    for (const span of node.templateSpans) {
      values = combine(values, expressionVariants(span.expression, variables, resolving))
        .map((value) => `${value}${span.literal.text}`);
    }
    return values;
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    return combine(
      expressionVariants(node.left, variables, resolving),
      expressionVariants(node.right, variables, resolving),
    );
  }
  if (ts.isConditionalExpression(node)) {
    return [
      ...expressionVariants(node.whenTrue, variables, resolving),
      ...expressionVariants(node.whenFalse, variables, resolving),
    ];
  }
  if (ts.isIdentifier(node)) {
    const local = variables.get(node.text);
    if (local && !resolving.has(node.text)) {
      return expressionVariants(local, variables, new Set(resolving).add(node.text));
    }
    return [`:${node.text}`];
  }
  if (ts.isPropertyAccessExpression(node)) {
    if (node.name.text === "toString") return expressionVariants(node.expression, variables, resolving);
    return [`:${node.name.text}`];
  }
  if (ts.isCallExpression(node)) {
    const callee = node.expression.getText();
    if (callee === "encodeURIComponent" || callee === "String") {
      return expressionVariants(node.arguments[0], variables, resolving);
    }
    if (callee.endsWith(".toString")) {
      return expressionVariants(node.expression.expression, variables, resolving);
    }
    return [`{${node.arguments.map((argument) => expressionVariants(argument, variables, resolving).join("|")).join(",")}}`];
  }
  if (ts.isNewExpression(node) && node.expression.getText() === "URLSearchParams") return ["{query}"];
  if (ts.isObjectLiteralExpression(node)) {
    return [`{${node.properties.map((property) => property.name?.getText()).filter(Boolean).join(",")}}`];
  }
  return [`{${node.getText()}}`];
}

function queryParameters(initializer, source, paths) {
  const parameters = new Set();
  for (const path of paths) {
    for (const [, name] of path.matchAll(/[?&]([A-Za-z][A-Za-z0-9_]*)=/g)) parameters.add(name);
  }
  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "set" &&
      ts.isStringLiteral(node.arguments[0])
    ) parameters.add(node.arguments[0].text);
    if (
      ts.isNewExpression(node) &&
      node.expression.getText(source) === "URLSearchParams" &&
      node.arguments?.[0] &&
      ts.isObjectLiteralExpression(node.arguments[0])
    ) {
      for (const property of node.arguments[0].properties) {
        if (ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property)) {
          parameters.add(property.name.getText(source).replaceAll('"', ""));
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  if (initializer) visit(initializer);
  return [...parameters].sort();
}

function requestMethod(init, source) {
  if (!init || !ts.isObjectLiteralExpression(init)) return "GET";
  for (const property of init.properties) {
    if (
      ts.isPropertyAssignment(property) &&
      property.name.getText(source).replaceAll('"', "") === "method" &&
      (ts.isStringLiteral(property.initializer) || ts.isNoSubstitutionTemplateLiteral(property.initializer))
    ) return property.initializer.text.toUpperCase();
  }
  return "GET";
}

function hasRequestBody(init, source) {
  if (!init || !ts.isObjectLiteralExpression(init)) return false;
  return init.properties.some((property) =>
    ts.isPropertyAssignment(property) && property.name.getText(source).replaceAll('"', "") === "body",
  );
}

function schemaNames(node) {
  const names = new Set();
  function visit(current) {
    if (ts.isIdentifier(current) && current.text.endsWith("Schema")) names.add(current.text);
    ts.forEachChild(current, visit);
  }
  if (node) visit(node);
  return [...names];
}

function normalizeZodSchema(schema, ancestors = new Set()) {
  if (!schema?._def) return null;
  if (ancestors.has(schema)) return { type: "recursive" };
  const nextAncestors = new Set(ancestors).add(schema);
  const definition = schema._def;
  switch (definition.type) {
    case "object": {
      const shape = typeof definition.shape === "function" ? definition.shape() : definition.shape;
      return {
        type: "object",
        properties: Object.fromEntries(Object.keys(shape).sort().map((key) => [
          key,
          normalizeZodSchema(shape[key], nextAncestors),
        ])),
        additionalProperties: definition.catchall?._def?.type !== "never",
      };
    }
    case "array":
      return { type: "array", items: normalizeZodSchema(definition.element, nextAncestors) };
    case "optional":
    case "nullable":
    case "default":
    case "nonoptional":
      return { type: definition.type, inner: normalizeZodSchema(definition.innerType, nextAncestors) };
    case "enum":
      return { type: "enum", values: Object.values(definition.entries).sort() };
    case "literal":
      return { type: "literal", values: [...definition.values] };
    case "union":
      return { type: "union", options: definition.options.map((option) => normalizeZodSchema(option, nextAncestors)) };
    case "discriminatedUnion":
      return { type: "discriminatedUnion", options: definition.options.map((option) => normalizeZodSchema(option, nextAncestors)) };
    case "record":
      return {
        type: "record",
        key: normalizeZodSchema(definition.keyType, nextAncestors),
        value: normalizeZodSchema(definition.valueType, nextAncestors),
      };
    case "tuple":
      return {
        type: "tuple",
        items: definition.items.map((item) => normalizeZodSchema(item, nextAncestors)),
        rest: definition.rest ? normalizeZodSchema(definition.rest, nextAncestors) : null,
      };
    default:
      return { type: definition.type ?? "unknown" };
  }
}

function implementationDetails(initializer, source) {
  const variables = collectLocalVariables(initializer);
  const operations = [];
  const zodUses = [];
  const normalizerSchemas = {
    normalizeCommunityDetail: ["communityDetailSchema"],
    normalizeCommunityList: ["communitySchema"],
  };
  function visit(node) {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (ts.isIdentifier(callee) && normalizerSchemas[callee.text]) {
        zodUses.push({
          schemas: normalizerSchemas[callee.text],
          direction: "response",
        });
      } else if (ts.isIdentifier(callee) && ["req", "performRequest"].includes(callee.text)) {
        const paths = expressionVariants(node.arguments[0], variables);
        operations.push({
          transport: "http",
          method: requestMethod(node.arguments[1], source),
          hasBody: hasRequestBody(node.arguments[1], source),
          paths,
          queryParameters: queryParameters(initializer, source, paths),
        });
      } else if (
        ts.isPropertyAccessExpression(callee) &&
        callee.name.text === "open" &&
        ts.isIdentifier(callee.expression) &&
        ts.isNewExpression(variables.get(callee.expression.text)) &&
        variables.get(callee.expression.text).expression.getText(source) === "XMLHttpRequest"
      ) {
        const paths = expressionVariants(node.arguments[1], variables)
          .map((path) => path.replace(/^:apiUrl/, ""));
        const hasBody = [];
        function findSend(current) {
          if (
            ts.isCallExpression(current) &&
            ts.isPropertyAccessExpression(current.expression) &&
            current.expression.name.text === "send" &&
            ts.isIdentifier(current.expression.expression) &&
            current.expression.expression.text === callee.expression.text &&
            current.arguments.length > 0
          ) hasBody.push(true);
          ts.forEachChild(current, findSend);
        }
        findSend(initializer);
        operations.push({
          transport: "http",
          method: expressionVariants(node.arguments[0], variables).join("").toUpperCase(),
          hasBody: hasBody.length > 0,
          paths,
          queryParameters: queryParameters(initializer, source, paths),
        });
      } else if (ts.isPropertyAccessExpression(callee) && callee.name.text === "parse") {
        const names = schemaNames(callee.expression);
        if (names.length) {
          const inputSchema = names.some((name) => /(Request|Query|Body|Path|Scope|Start|Verify|Update)Schema$/.test(name));
          const responseSchema = names.some((name) => /ResponseSchema$/.test(name));
          const eventSchema = names.some((name) => /EventSchema$/.test(name));
          zodUses.push({
            schemas: names,
            direction: eventSchema
              ? "event"
              : inputSchema
                ? "request"
                : responseSchema || containsRequest(node.arguments[0], variables)
                  ? "response"
                  : "unknown",
          });
        }
      }
    } else if (ts.isNewExpression(node) && node.expression.getText(source) === "EventSource") {
      const paths = expressionVariants(node.arguments?.[0], variables).map((path) => path.replace(/^:apiUrl/, ""));
      operations.push({
        transport: "sse",
        method: "GET",
        hasBody: false,
        paths,
        queryParameters: queryParameters(initializer, source, paths),
      });
    }
    ts.forEachChild(node, visit);
  }
  visit(initializer);
  return { operations, zodUses };
}

function findFunction(source, name) {
  let result;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) result = node;
    if (!result) ts.forEachChild(node, visit);
  }
  visit(source);
  return result;
}

function containsRequest(node, variables = new Map(), resolving = new Set()) {
  if (!node) return false;
  if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "req") return true;
  let found = false;
  if (ts.isIdentifier(node) && variables.has(node.text) && !resolving.has(node.text)) {
    found = containsRequest(variables.get(node.text), variables, new Set(resolving).add(node.text));
  }
  ts.forEachChild(node, (child) => {
    if (containsRequest(child, variables, resolving)) found = true;
  });
  return found;
}

function mockBehavior(initializer, source) {
  const body = initializer?.getText(source) ?? "";
  const behaviors = [];
  if (/cursor|nextCursor|hasMore|limit/.test(body)) behaviors.push("pagination-or-limit");
  if (/\.sort\(|\.reverse\(|createdAt|seq/.test(body)) behaviors.push("ordered-results");
  if (/emitReactionEvent|reactionListeners|subscribeReactionEvents/.test(body)) behaviors.push("realtime-reaction-events");
  if (/setMyReactionSummary|\.push\(|\.splice\(|\bdelete\b/.test(body)) behaviors.push("mutates-mock-state");
  if (/optimistic|onMutate|setQueryData/.test(body)) behaviors.push("optimistic-update");
  return behaviors;
}

async function walk(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || ["node_modules", ".next", ".next-dev", ".next-e2e", ".next-build", "test-results", "playwright-report"].includes(entry.name)) continue;
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(path));
    else if (/\.(ts|tsx)$/.test(entry.name)) files.push(path);
  }
  return files;
}

const [typesText, realText, mockText] = await Promise.all([
  readFile(apiTypesPath, "utf8"),
  readFile(realPath, "utf8"),
  readFile(mockPath, "utf8"),
]);
const typesSource = parse(apiTypesPath, typesText);
const realSource = parse(realPath, realText);
const mockSource = parse(mockPath, mockText);
let apiInterface;
function findApiInterface(node) {
  if (ts.isInterfaceDeclaration(node) && node.name.text === "ApiClient") apiInterface = node;
  ts.forEachChild(node, findApiInterface);
}
findApiInterface(typesSource);

const realMethods = propertyMap(findVariable(realSource, "realApi"));
const mockInitializer = findVariable(mockSource, "mockApi");
const mockMethods = propertyMap(ts.isCallExpression(mockInitializer) ? mockInitializer.arguments[0] : mockInitializer);

const methods = apiInterface.members.filter(ts.isMethodSignature).map((member) => {
  const name = member.name.getText(typesSource).replaceAll('"', "");
  const real = realMethods.get(name);
  const mock = mockMethods.get(name);
  const realDetails = implementationDetails(real, realSource);
  const comments = typesText.slice(member.getFullStart(), member.getStart());
  return {
    method: name,
    request: (member.parameters ?? []).map((parameter) => ({
      name: parameter.name.getText(typesSource),
      type: parameter.type?.getText(typesSource) ?? "unknown",
      optional: Boolean(parameter.questionToken || parameter.initializer),
    })),
    response: member.type?.getText(typesSource) ?? "unknown",
    operations: realDetails.operations,
    sharedSchemas: realDetails.zodUses,
    featureFlag: "NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi)",
    proposed: /PROPOSED/.test(comments),
    mockBehaviors: mockBehavior(mock, mockSource),
  };
});
const refreshHelper = findFunction(realSource, "refreshSession");
const internalOperations = implementationDetails(refreshHelper, realSource).operations;
const missingImplementations = methods.filter((method) => !realMethods.has(method.method) || !mockMethods.has(method.method));
const missingOperations = methods.filter((method) => method.operations.length === 0);
if (missingImplementations.length || missingOperations.length) {
  throw new Error(
    `Incomplete frontend contract extraction; missing implementations: ${missingImplementations.map((method) => method.method).join(", ")}; missing operations: ${missingOperations.map((method) => method.method).join(", ")}`,
  );
}
const sharedSchemaNames = [...new Set(methods.flatMap((method) =>
  method.sharedSchemas.flatMap((entry) => entry.schemas),
))].sort();
const sharedSchemas = Object.fromEntries(sharedSchemaNames.flatMap((name) =>
  sharedRuntime[name] ? [[name, normalizeZodSchema(sharedRuntime[name])]] : [],
));

const uiFiles = await walk(resolve(root, "frontend"));
const realtimeConsumers = {};
const optimisticUpdateFiles = [];
const cacheInvalidationFiles = [];
const sseEndpoints = [];
for (const path of uiFiles) {
  const text = await readFile(path, "utf8");
  const file = relative(root, path).split(sep).join("/");
  if (/onMutate|setQueryData/.test(text)) optimisticUpdateFiles.push(file);
  if (/invalidateQueries|setQueryData/.test(text)) cacheInvalidationFiles.push(file);
  for (const [, event] of text.matchAll(/(?:addEventListener\s*\(\s*|type\s*:\s*|\.type\s*===?\s*)["']([a-z][a-z0-9._-]+)["']/g)) {
    if (event.includes(".")) (realtimeConsumers[event] ??= []).push(file);
  }
  if (/new EventSource\(/.test(text)) (realtimeConsumers["SSE connection"] ??= []).push(file);
  if (/\.onmessage\s*=/.test(text)) (realtimeConsumers["SSE message"] ??= []).push(file);
  for (const [, url] of text.matchAll(/new EventSource\(\s*([^,\n)]+)/g)) {
    sseEndpoints.push({ file, urlExpression: url.trim() });
  }
}

const contract = {
  generatedFrom: [
    "frontend/lib/api/types.ts",
    "frontend/lib/api/real.ts",
    "frontend/lib/api/mock.ts",
    "frontend UI event/query consumers",
  ],
  mockSelector: "NEXT_PUBLIC_USE_MOCK",
  errorEnvelope: {
    format: "accepts nested {error:{...}} or bare error",
    fields: { code: "string", message: "string", field: "string|null|optional" },
  },
  apiMethodCount: methods.length,
  internalOperations,
  sharedSchemas,
  schemaCoverage: {
    methodsWithRequestSchemas: methods.filter((method) => method.sharedSchemas.some((entry) => entry.direction === "request")).length,
    methodsWithResponseSchemas: methods.filter((method) => method.sharedSchemas.some((entry) => entry.direction === "response")).length,
    methodsWithEventSchemas: methods.filter((method) => method.sharedSchemas.some((entry) => entry.direction === "event")).length,
    methodsWithoutResponseSchemas: methods.filter((method) =>
      method.operations.some((operation) => operation.transport === "http") &&
      !method.sharedSchemas.some((entry) => entry.direction === "response"),
    ).map((method) => method.method),
  },
  methods,
  uiBehaviors: {
    optimisticUpdateFiles,
    cacheInvalidationFiles,
    sseEndpoints,
    realtimeConsumers: Object.fromEntries(
      Object.entries(realtimeConsumers).map(([event, files]) => [event, [...new Set(files)]]),
    ),
  },
};

const destination = resolve(root, "scripts/parity/frontend-contract.json");
await writeFile(destination, `${JSON.stringify(contract, null, 2)}\n`);
console.log(`Wrote ${relative(root, destination)} (${methods.length} API methods).`);
