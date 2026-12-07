import 'reflect-metadata';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const gatewayPackage = resolve(root, 'backend/gateway/package.json');
const require = createRequire(gatewayPackage);
const ts = require('typescript');
const shared = require('@square/shared') as Record<string, unknown>;

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgres://parity:parity@127.0.0.1:55432/square';
process.env.DIRECT_URL = process.env.DATABASE_URL;
process.env.REDIS_URL = 'redis://127.0.0.1:56379';
process.env.AUTH_CODE_PEPPER = '';
process.env.AUTH_TEST_MODE = 'false';
process.env.AUTH_DEV_BYPASS = 'false';
process.env.DEV_EXPOSE_AUTH_CODE = 'false';
process.env.JWT_PUBLIC_KEY = '';
process.env.JWT_PRIVATE_KEY = '';
process.env.RESEND_API_KEY = '';
process.env.RESEND_SENDER_EMAIL = '';
process.env.CLOUDINARY_CLOUD_NAME = '';
process.env.CLOUDINARY_API_KEY = '';
process.env.CLOUDINARY_API_SECRET = '';

const { RequestMethod } = require('@nestjs/common');
const { MODULE_METADATA, METHOD_METADATA, PATH_METADATA } = require('@nestjs/common/constants');

function parse(sourcePath: string, text: string) {
  return ts.createSourceFile(sourcePath, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}

async function sourceFiles(directory: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await sourceFiles(path)));
    else if (entry.name.endsWith('.ts')) files.push(path);
  }
  return files;
}

function decoratorName(decorator: any, source: any): string {
  const expression = decorator.expression;
  return ts.isCallExpression(expression)
    ? expression.expression.getText(source)
    : expression.getText(source);
}

function decoratorArgument(decorator: any, source: any): string | undefined {
  if (!ts.isCallExpression(decorator.expression)) return undefined;
  const first = decorator.expression.arguments[0];
  return first && (ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first))
    ? first.text
    : undefined;
}

function decorators(node: any): any[] {
  return node?.modifiers?.filter(ts.isDecorator) ?? [];
}

function schemaUses(node: any, source: any, sharedNames: Set<string>) {
  const results: Array<{
    name: string;
    direction: 'request' | 'response' | 'event';
    shared: boolean;
    input: string;
    fields: string[];
  }> = [];
  function fields(name: string) {
    const sharedSchema = shared[name] as { shape?: Record<string, unknown> } | undefined;
    if (sharedSchema?.shape) return Object.keys(sharedSchema.shape).sort();
    let result: string[] = [];
    function findDeclaration(current: any) {
      if (
        ts.isVariableDeclaration(current) &&
        ts.isIdentifier(current.name) &&
        current.name.text === name
      ) {
        function findObjectSchema(schemaNode: any) {
          if (
            ts.isCallExpression(schemaNode) &&
            ts.isPropertyAccessExpression(schemaNode.expression) &&
            schemaNode.expression.name.text === 'object' &&
            schemaNode.arguments[0] &&
            ts.isObjectLiteralExpression(schemaNode.arguments[0])
          ) {
            result = schemaNode.arguments[0].properties
              .map((property: any) => property.name?.getText(source).replaceAll('"', ''))
              .filter(Boolean);
            return;
          }
          ts.forEachChild(schemaNode, findObjectSchema);
        }
        if (current.initializer) findObjectSchema(current.initializer);
      }
      if (result.length === 0) ts.forEachChild(current, findDeclaration);
    }
    findDeclaration(source);
    return result.sort();
  }
  function visit(current: any) {
    if (
      ts.isCallExpression(current) &&
      ts.isPropertyAccessExpression(current.expression) &&
      ['parse', 'safeParse'].includes(current.expression.name.text)
    ) {
      const schemaIdentifiers: string[] = [];
      function findSchemaNames(expression: any) {
        if (ts.isIdentifier(expression) && expression.text.endsWith('Schema'))
          schemaIdentifiers.push(expression.text);
        ts.forEachChild(expression, findSchemaNames);
      }
      findSchemaNames(current.expression.expression);
      for (const name of schemaIdentifiers) {
        const argumentText = current.arguments[0]?.getText(source) ?? '';
        const isRequestInput =
          current.expression.name.text === 'safeParse' &&
          /\b(body|role|query|params|input|data)\b/.test(argumentText);
        const direction = /EventSchema$/.test(name)
          ? 'event'
          : isRequestInput ||
              /(Request|Query|Body|Path|Params|Scope|Start|Verify|Update)Schema$/.test(name)
            ? 'request'
            : 'response';
        results.push({
          name,
          direction,
          shared: sharedNames.has(name),
          input: current.arguments[0]?.getText(source) ?? '',
          fields: fields(name),
        });
      }
    }
    ts.forEachChild(current, visit);
  }
  if (node) visit(node);
  return [
    ...new Map(results.map((result) => [`${result.direction}:${result.name}`, result])).values(),
  ];
}

function normalizeZodSchema(schema: any, ancestors = new Set<any>()): unknown {
  if (!schema?._def) return null;
  if (ancestors.has(schema)) return { type: 'recursive' };
  const nextAncestors = new Set(ancestors).add(schema);
  const definition = schema._def;
  switch (definition.type) {
    case 'object': {
      const shape = typeof definition.shape === 'function' ? definition.shape() : definition.shape;
      return {
        type: 'object',
        properties: Object.fromEntries(
          Object.keys(shape)
            .sort()
            .map((key) => [key, normalizeZodSchema(shape[key], nextAncestors)])
        ),
        additionalProperties: definition.catchall?._def?.type !== 'never',
      };
    }
    case 'array':
      return { type: 'array', items: normalizeZodSchema(definition.element, nextAncestors) };
    case 'optional':
    case 'nullable':
    case 'default':
    case 'nonoptional':
      return {
        type: definition.type,
        inner: normalizeZodSchema(definition.innerType, nextAncestors),
      };
    case 'enum':
      return { type: 'enum', values: Object.values(definition.entries).sort() };
    case 'literal':
      return { type: 'literal', values: [...definition.values] };
    case 'union':
    case 'discriminatedUnion':
      return {
        type: definition.type,
        options: definition.options.map((option: any) => normalizeZodSchema(option, nextAncestors)),
      };
    case 'record':
      return {
        type: 'record',
        key: normalizeZodSchema(definition.keyType, nextAncestors),
        value: normalizeZodSchema(definition.valueType, nextAncestors),
      };
    case 'tuple':
      return {
        type: 'tuple',
        items: definition.items.map((item: any) => normalizeZodSchema(item, nextAncestors)),
        rest: definition.rest ? normalizeZodSchema(definition.rest, nextAncestors) : null,
      };
    default:
      return { type: definition.type ?? 'unknown' };
  }
}

function rateLimits(node: any, source: any) {
  const limits: Array<Record<string, unknown>> = [];
  function visit(current: any) {
    if (
      ts.isCallExpression(current) &&
      ts.isPropertyAccessExpression(current.expression) &&
      ['consume', 'consumeLimit'].includes(current.expression.name.text)
    ) {
      limits.push({ expression: current.getText(source) });
    }
    ts.forEachChild(current, visit);
  }
  if (node) visit(node);
  return limits;
}

function requestParameters(method: any, source: any) {
  return method.parameters.map((parameter: any) => ({
    name: parameter.name.getText(source),
    type: parameter.type?.getText(source) ?? 'inferred',
    decorators: decorators(parameter).map((decorator) => ({
      name: decoratorName(decorator, source),
      argument: decoratorArgument(decorator, source),
    })),
  }));
}

function sourceLine(source: any, node: any) {
  return source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
}

function pathArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'string') return [value];
  return [''];
}

function joinPath(prefix: string, route: string) {
  return `/${[prefix, route]
    .map((part) => part.replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/')}`;
}

function httpMethod(value: number) {
  const entry = Object.entries(RequestMethod).find(
    ([key, candidate]) => !/^\d+$/.test(key) && candidate === value
  );
  return entry?.[0] ?? 'UNKNOWN';
}

function ownerService(controllerName: string) {
  const domains: Record<string, string> = {
    IdentityController: 'auth/users/settings',
    PlatformController: 'communities/assets',
    ConversationController: 'chat/dm/mentions/unread',
    ContentController: 'assets/feeds/events/lists/boards/campaigns',
    ModerationController: 'moderation',
    ReactionsController: 'reactions',
    ReputationController: 'ranks',
    GatewayController: 'system/config',
    HealthController: 'health',
  };
  return domains[controllerName] ?? 'gateway';
}

function hasDecorator(nodes: any[], name: string, source: any) {
  return nodes.some((node) => decoratorName(node, source).split('.').at(-1) === name);
}

function objectProperty(object: any, name: string) {
  if (!object || !ts.isObjectLiteralExpression(object)) return undefined;
  return object.properties.find(
    (property: any) =>
      ts.isPropertyAssignment(property) && property.name.getText().replaceAll('"', '') === name
  )?.initializer;
}

function outboxEvents(source: any, filePath: string) {
  const found: Array<Record<string, unknown>> = [];
  function visit(node: any) {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'insertOutboxEvent'
    ) {
      const eventObject = node.arguments[1];
      const type = objectProperty(eventObject, 'type');
      if (type && ts.isStringLiteral(type)) {
        const data = objectProperty(eventObject, 'data');
        const payloadFields =
          data && ts.isObjectLiteralExpression(data)
            ? data.properties.map(
                (property: any) => property.name?.getText().replaceAll('"', '') ?? 'spread'
              )
            : [];
        found.push({
          name: type.text,
          transport: 'outbox',
          payloadFields,
          source: `${relative(root, filePath).split(sep).join('/')}:${sourceLine(source, node)}`,
        });
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return found;
}

async function main() {
  const appModulePath = pathToFileURL(resolve(root, 'backend/gateway/dist/app.module.js')).href;
  const { AppModule } = await import(appModulePath);

  const sourcePaths = await sourceFiles(resolve(root, 'backend/gateway/src'));
  const parsedSources = await Promise.all(
    sourcePaths.map(async (path) => {
      const source = parse(path, await readFile(path, 'utf8'));
      return { path, source };
    })
  );
  const controllerSources = new Map<string, { path: string; source: any; declaration: any }>();
  for (const { path, source } of parsedSources) {
    function findControllers(node: any) {
      if (ts.isClassDeclaration(node) && node.name) {
        controllerSources.set(node.name.text, { path, source, declaration: node });
      }
      ts.forEachChild(node, findControllers);
    }
    findControllers(source);
  }

  const controllerTypes: Function[] =
    Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, AppModule) ?? [];
  const sharedNames = new Set(Object.keys(shared).filter((name) => name.endsWith('Schema')));
  const routes: Array<Record<string, unknown>> = [];
  for (const controller of controllerTypes) {
    const controllerPath = Reflect.getMetadata(PATH_METADATA, controller) ?? '';
    const controllerSource = controllerSources.get(controller.name);
    const classDecorators = decorators(controllerSource?.declaration);
    const prototype = controller.prototype;
    for (const methodName of Object.getOwnPropertyNames(prototype)) {
      if (methodName === 'constructor') continue;
      const handler = prototype[methodName];
      const routePath = Reflect.getMetadata(PATH_METADATA, handler);
      const requestMethod = Reflect.getMetadata(METHOD_METADATA, handler);
      if (routePath === undefined || requestMethod === undefined) continue;

      const declaration = controllerSource?.declaration.members.find(
        (member: any) =>
          ts.isMethodDeclaration(member) &&
          member.name?.getText(controllerSource.source).replaceAll('"', '') === methodName
      );
      if (!declaration)
        throw new Error(`Missing source declaration for ${controller.name}.${methodName}`);
      const methodDecorators = decorators(declaration);
      const isPublic =
        Reflect.getMetadata('square:public', handler) === true ||
        Reflect.getMetadata('square:public', controller) === true;
      const verb = httpMethod(requestMethod);
      const paths = pathArray(routePath).map((path) => {
        const prefixed = joinPath(String(controllerPath), path);
        return ['healthz', 'readyz', 'metrics'].includes(prefixed.replace(/^\//, ''))
          ? prefixed
          : joinPath('v1', prefixed);
      });
      const usedSchemas = schemaUses(declaration.body, controllerSource.source, sharedNames);
      const parameters = requestParameters(declaration, controllerSource.source);
      routes.push({
        method: verb,
        paths,
        handler: methodName,
        auth: isPublic ? 'public' : 'authenticated cookie session',
        guards: [
          'JwtAuthGuard (global)',
          ...(verb === 'GET' || verb === 'HEAD' || verb === 'OPTIONS'
            ? []
            : ['CsrfGuard (global; origin and double-submit when session cookie exists)']),
          ...methodDecorators
            .filter((item: any) =>
              ['UseGuards', 'Roles'].includes(
                decoratorName(item, controllerSource.source).split('.').at(-1)
              )
            )
            .map((item: any) => item.getText(controllerSource.source)),
        ],
        roles: [
          ...classDecorators.filter(
            (item) => decoratorName(item, controllerSource.source).split('.').at(-1) === 'Roles'
          ),
          ...methodDecorators.filter(
            (item: any) =>
              decoratorName(item, controllerSource.source).split('.').at(-1) === 'Roles'
          ),
        ].map((item: any) => item.getText(controllerSource.source)),
        requestParameters: parameters,
        requestSchemas: usedSchemas.filter((schema) => schema.direction === 'request'),
        responseSchemas: usedSchemas.filter((schema) => schema.direction === 'response'),
        eventSchemas: usedSchemas.filter((schema) => schema.direction === 'event'),
        rateLimits: rateLimits(declaration.body, controllerSource.source),
        rateLimitNote:
          'Empty means no direct rate-limiter call in the route handler; downstream service checks may apply.',
        inlineAuthorizationPresent:
          /role|owner|moderator|membership|participant|blocked|member/i.test(
            declaration.body?.getText(controllerSource.source) ?? ''
          ),
        owningService: ownerService(controller.name),
        controller: controller.name,
        source: `${relative(root, controllerSource.path).split(sep).join('/')}:${sourceLine(controllerSource.source, declaration)}`,
      });
    }
  }

  const servicePackages = (await readdir(resolve(root, 'backend'), { withFileTypes: true }))
    .filter(
      (entry) =>
        entry.isDirectory() &&
        entry.name !== 'gateway' &&
        entry.name !== 'kernel' &&
        existsSync(resolve(root, 'backend', entry.name, 'package.json'))
    )
    .map((entry) => entry.name);
  const nonGatewayHttpSources: string[] = [];
  for (const service of servicePackages) {
    const sourceDirectory = resolve(root, 'backend', service, 'src');
    if (!existsSync(sourceDirectory)) continue;
    const files = await sourceFiles(sourceDirectory);
    for (const path of files) {
      const text = await readFile(path, 'utf8');
      if (
        /@Controller\s*\(|\bfastify\.route\s*\(|\brouter\.(get|post|put|patch|delete)\s*\(/.test(
          text
        )
      ) {
        nonGatewayHttpSources.push(relative(root, path).split(sep).join('/'));
      }
    }
  }

  const backendEvents = parsedSources.flatMap(({ path, source }) => outboxEvents(source, path));
  const eventByName = new Map<string, Record<string, unknown>>();
  for (const event of backendEvents) {
    const existing = eventByName.get(String(event.name));
    if (existing) {
      existing.sources = [...(existing.sources as string[]), String(event.source)];
    } else {
      eventByName.set(String(event.name), {
        ...event,
        sources: [String(event.source)],
      });
    }
  }
  const frontendContractPath = resolve(root, 'scripts/parity/frontend-contract.json');
  const frontendContract = JSON.parse(await readFile(frontendContractPath, 'utf8'));
  const eventSchemaShapes = frontendContract.sharedSchemas;
  const realtime = {
    transport: 'SSE',
    endpoints: routes
      .filter(
        (route) =>
          route.controller === 'ReactionsController' && route.handler === 'streamRoomReactions'
      )
      .flatMap((route) => route.paths),
    auth: 'authenticated cookie session',
    supportsLastEventIdResume: false,
    sseEventTypes: ['reaction.resync', 'reaction.updated'],
    outboxEvents: [...eventByName.values()],
    frontendConsumedEvents: frontendContract.uiBehaviors.realtimeConsumers,
  };

  const contract = {
    generatedFrom:
      'Nest route decorator metadata on compiled AppModule controllers plus source Zod/auth/rate declarations',
    runtime: {
      introspection: 'Nest controller/method PATH_METADATA and METHOD_METADATA',
      compiledModule: 'backend/gateway/dist/app.module.js',
      controllerCount: controllerTypes.length,
      routeCount: routes.length,
      prefix: '/v1 except /healthz, /readyz, /metrics',
    },
    services: [
      {
        name: 'gateway',
        routeCount: routes.length,
        ownsControllers: [...new Set(routes.map((route) => route.controller))],
      },
      ...servicePackages.map((name) => ({
        name,
        httpRouteCount: 0,
        routeSourceFiles: nonGatewayHttpSources.filter((path) =>
          path.startsWith(`backend/${name}/`)
        ),
      })),
    ],
    realtime,
    errorEnvelope: {
      shape: {
        error: { code: 'string', message: 'string', field: 'string|null', requestId: 'string' },
      },
      source: 'backend/kernel/src/errors.ts',
    },
    sharedEventSchemaShapes: {
      reactionResyncEventSchema: eventSchemaShapes.reactionStreamEventSchema,
      reactionUpdatedEventSchema: eventSchemaShapes.reactionStreamEventSchema,
    },
    sharedSchemas: Object.fromEntries(
      [...sharedNames].flatMap((name) =>
        shared[name] ? [[name, normalizeZodSchema(shared[name])]] : []
      )
    ),
    routes,
  };
  const output = resolve(root, 'scripts/parity/backend-contract.json');
  await writeFile(output, `${JSON.stringify(contract, null, 2)}\n`);
  console.log(
    `Wrote ${relative(root, output)} (${routes.length} Nest routes; ${servicePackages.length} non-gateway service packages scanned).`
  );
}

main().catch((error: unknown) => {
  console.error('Could not generate the backend route inventory', error);
  process.exitCode = 1;
});
