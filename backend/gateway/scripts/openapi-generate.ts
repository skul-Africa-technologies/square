import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { getSharedOpenApiSchemas } from '@square/shared';

type Route = {
  method: string;
  paths: string[];
  handler: string;
  auth: string;
  requestParameters: Array<{
    name: string;
    type: string;
    decorators: Array<{ name: string; argument?: string }>;
  }>;
  requestSchemas: Array<{ name: string; shared: boolean }>;
  responseSchemas: Array<{ name: string; shared: boolean }>;
  eventSchemas: Array<{ name: string; shared: boolean }>;
  rateLimits: Array<{ expression: string }>;
  owningService: string;
  controller: string;
};

const root = resolve(__dirname, '../../../');
const outputPath = resolve(root, 'docs/openapi.json');
const backendContractPath = resolve(root, 'scripts/parity/backend-contract.json');
const httpMethods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
type OpenApiParameter = {
  name: string;
  in: string;
  required: boolean;
  schema: object;
  description?: string;
};

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, stable(item)])
    );
  }
  return value;
}

function propertySchema(type: string): Record<string, unknown> {
  if (type === 'number') return { type: 'integer' };
  if (type === 'boolean') return { type: 'boolean' };
  return { type: 'string' };
}

function componentSchema(names: string[], schemas: Record<string, Record<string, unknown>>) {
  const refs = names
    .filter((name) => schemas[name])
    .map((name) => ({ $ref: `#/components/schemas/${name}` }));
  if (refs.length === 0) return undefined;
  return refs.length === 1 ? refs[0] : { oneOf: refs };
}

function successSchema(route: Route, schemas: Record<string, Record<string, unknown>>) {
  const names = route.responseSchemas
    .filter((schema) => schema.shared)
    .map((schema) => schema.name);
  return componentSchema(names, schemas);
}

function bodySchema(route: Route, schemas: Record<string, Record<string, unknown>>) {
  const names = route.requestSchemas.filter((schema) => schema.shared).map((schema) => schema.name);
  return componentSchema(names, schemas);
}

function queryPropertySchema(
  route: Route,
  name: string,
  schemas: Record<string, Record<string, unknown>>
) {
  for (const requestSchema of route.requestSchemas) {
    if (!requestSchema.shared) continue;
    const properties = schemas[requestSchema.name]?.properties;
    if (!properties || typeof properties !== 'object') continue;
    const property = (properties as Record<string, unknown>)[name];
    if (property && typeof property === 'object') return property;
  }
  return undefined;
}

function summarize(handler: string): string {
  return handler
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/^./, (letter) => letter.toUpperCase());
}

function makeOperation(
  route: Route,
  path: string,
  schemas: Record<string, Record<string, unknown>>
) {
  const parameters: OpenApiParameter[] = route.requestParameters.flatMap((parameter) => {
    const decorator = parameter.decorators.find(({ name }) => name === 'Param' || name === 'Query');
    if (!decorator) return [];
    const name = decorator.argument ?? parameter.name;
    return [
      {
        name,
        in: decorator.name === 'Param' ? 'path' : 'query',
        required: decorator.name === 'Param',
        schema: queryPropertySchema(route, name, schemas) ?? propertySchema(parameter.type),
      },
    ];
  });
  const params = [...path.matchAll(/\{([^}]+)\}/g)].map(([, name]) => name);
  for (const name of params) {
    if (!parameters.some((parameter) => parameter.name === name && parameter.in === 'path')) {
      parameters.push({ name, in: 'path', required: true, schema: { type: 'string' } });
    }
  }
  if (route.method !== 'GET') {
    parameters.push({
      name: 'X-Square-CSRF',
      in: 'header',
      required: false,
      schema: { type: 'string' },
      description: 'Double-submit CSRF token for writes using the session cookie.',
    });
  }

  const success = successSchema(route, schemas);
  const isGoogleRedirect = route.handler === 'startGoogle' || route.handler === 'googleCallback';
  const responses: Record<string, unknown> = isGoogleRedirect
    ? {
        '302': {
          description:
            route.handler === 'startGoogle'
              ? "Redirects to Google's authorization endpoint."
              : 'Redirects to the login, signup setup, or Home route on the frontend.',
          headers: { Location: { schema: { type: 'string', format: 'uri-reference' } } },
        },
        ...(route.handler === 'startGoogle'
          ? { '404': { description: 'Google sign-in is disabled.' } }
          : {}),
        default: {
          description: 'Error response',
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/apiErrorEnvelopeSchema' } },
          },
        },
      }
    : {
        '200': {
          description: 'Successful response',
          ...(success ? { content: { 'application/json': { schema: success } } } : {}),
        },
        default: {
          description: 'Error response',
          content: {
            'application/json': { schema: { $ref: '#/components/schemas/apiErrorEnvelopeSchema' } },
          },
        },
      };
  const operation: Record<string, unknown> = {
    operationId: `${route.controller.replace(/Controller$/, '')}_${route.handler}`,
    tags: [route.owningService],
    summary:
      route.handler === 'startGoogle'
        ? 'Start Google sign-in with OpenID Connect'
        : route.handler === 'googleCallback'
          ? 'Complete Google sign-in callback'
          : summarize(route.handler),
    description: isGoogleRedirect
      ? route.handler === 'startGoogle'
        ? 'Starts an Authorization Code flow with PKCE and stores single-use state in a short-lived HttpOnly cookie.'
        : 'Exchanges the authorization code server-side, verifies the ID token and redirects without exposing tokens.'
      : route.auth === 'public'
        ? 'No session cookie required.'
        : path === '/v1/communities/{id}/media/{kind}'
          ? 'Requires an authenticated cookie session. Icon uploads accept PNG, JPG, or WebP up to 5 MB, require at least 256 pixels on the shortest side, reject images over 40 megapixels, and are downscaled, center-cropped to a square, and re-encoded as WebP. Banner uploads remain limited to 4 MB.'
        : 'Requires an authenticated cookie session.',
    security: route.auth === 'public' ? [] : [{ cookieAuth: [] }],
    parameters,
    responses,
    'x-rate-limit': route.rateLimits.length
      ? route.rateLimits.map(({ expression }) => expression)
      : 'No route-local limiter detected.',
  };
  if (
    route.method !== 'GET' &&
    route.requestParameters.some((parameter) =>
      parameter.decorators.some(({ name }) => name === 'Body')
    )
  ) {
    const schema = bodySchema(route, schemas);
    if (schema) {
      operation.requestBody = {
        required: true,
        content: { 'application/json': { schema } },
      };
    }
  }
  if (route.method === 'POST' && path === '/v1/communities/{id}/media/{kind}') {
    operation.requestBody = {
      required: true,
      description: 'For kind=icon, the maximum file size is 5 MB; for kind=banner, it is 4 MB.',
      content: Object.fromEntries(
        ['image/png', 'image/jpeg', 'image/webp'].map((mediaType) => [
          mediaType,
          { schema: { type: 'string', format: 'binary' } },
        ]),
      ),
    };
  }
  if (path === '/v1/stream') {
    operation['x-sse-events'] = route.eventSchemas
      .filter(({ shared }) => shared)
      .map(({ name }) => ({
        name,
        schema: { $ref: `#/components/schemas/${name}` },
      }));
  }
  return operation;
}

async function main(): Promise<void> {
  const backend = JSON.parse(await readFile(backendContractPath, 'utf8')) as { routes: Route[] };
  const schemas = getSharedOpenApiSchemas();
  const paths: Record<string, Record<string, unknown>> = {};
  const tagNames = new Set<string>();

  for (const route of backend.routes) {
    if (!httpMethods.has(route.method)) continue;
    if (route.method === 'GET' && ['/metrics', '/healthz', '/readyz'].includes(route.paths[0]))
      continue;
    if (route.paths.some((path) => path.includes('/_dev/') || path.includes('/admin/'))) continue;
    for (const path of route.paths) {
      const openApiPath = path.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
      tagNames.add(route.owningService);
      (paths[openApiPath] ??= {})[route.method.toLowerCase()] = makeOperation(
        route,
        openApiPath,
        schemas
      );
    }
  }

  const document = stable({
    openapi: '3.1.0',
    info: {
      title: 'Square API',
      version: '1.0.0',
      description: [
        'Generated from gateway route metadata and shared Zod schemas.',
        'Authenticated operations use the __Host-sq_access session cookie.',
        'Cookie-authenticated writes use the X-Square-CSRF double-submit header.',
        'Errors use { error: { code, message, field, requestId } }; rate-limited responses include Retry-After.',
        'Cursor pagination uses opaque cursors returned as nextCursor.',
        'SSE operations advertise their event catalogue in x-sse-events.',
      ].join('\n\n'),
    },
    tags: [...tagNames].sort().map((name) => ({ name })),
    paths,
    components: {
      securitySchemes: {
        cookieAuth: { type: 'apiKey', in: 'cookie', name: '__Host-sq_access' },
      },
      schemas: {
        ...schemas,
        apiErrorEnvelopeSchema: zodErrorSchema(),
      },
    },
  });
  const expected = `${JSON.stringify(document, null, 2)}\n`;
  if (process.argv.includes('--check')) {
    const current = await readFile(outputPath, 'utf8').catch(() => '');
    if (current !== expected)
      throw new Error('docs/openapi.json is out of date; run `pnpm openapi:generate`.');
    return;
  }
  await writeFile(outputPath, expected);
  console.log('Generated docs/openapi.json from gateway route metadata and shared Zod schemas.');
}

function zodErrorSchema(): Record<string, unknown> {
  return getSharedOpenApiSchemas().apiErrorEnvelopeSchema;
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'unknown error';
  process.stderr.write(`OpenAPI generation failed: ${message}\n`);
  process.exitCode = 1;
});
