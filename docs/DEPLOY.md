# Frontend deployment

## Backend production readiness

The current deployment instructions and root `build`/`start` scripts cover the
frontend only. The gateway can be started with `pnpm dev:backend` or
`pnpm start:backend`, but it is **not production-ready**: significant blueprint
routes, authorization checks, service profiles and parity tests are still
missing. Authentication supports Google OpenID Connect, signed sessions and
refresh-token rotation; email-code sign-in is disabled in production by
default. Student verification is not implemented and other auth workflows
remain incomplete. See [the parity audit](./parity-matrix.md) for the frontend
feature-by-feature gaps and [the backend blueprint](./backend-blueprint.md)
for the target contract. Signup asks users to self-report whether they are
students or alumni; that choice does not verify student status or grant a
verification badge.

## Database schemas and migrations

Run `pnpm db:migrate` to apply pending SQL migrations. Run `pnpm db:status` to
show the migration count and application tables visible through both
`DATABASE_URL` and `DIRECT_URL`; use `pnpm db:status -- --timeout 15000` to
change its connection/query timeout in milliseconds. Connection failures
identify common SSL, hostname, credential, and timeout causes without printing
either connection string. Application tables are intentionally separated into schemas such as
`users`, `identity`, `communities`, `chat`, and `dm`, not placed in `public`.
If a database dashboard is filtered to `public`, it can appear empty even when
the application tables exist; expand/select the application schemas instead.

Migration `0011_institution_directory.sql` adds searchable institution
metadata, aliases, trigram indexes and the self-reported education status.
The existing four institutions are only an initial directory, not a complete
registry; add a vetted institution dataset before presenting it as exhaustive.
Search is backed by PostgreSQL `pg_trgm` indexes over names and aliases.

The root `.env.example` documents variables currently parsed by the backend.
It is not a production deployment recipe: setting those variables does not
implement missing auth, endpoint, worker or launch-profile behavior. Keep the
frontend in mock mode until the parity requirements pass against the real API.

## Pxxl

Configure the service to build from the repository root:

- **Root directory:** repository root
- **Node version:** 22 or newer (`.nvmrc` is `22`)
- **Install command:** `pnpm install --frozen-lockfile`
- **Build command:** `pnpm build`
- **Start command:** `pnpm start`
- **Port:** `PORT` (the server binds to `0.0.0.0`; defaults to `8888`)
- **Node heap (running app):** the frontend start scripts set `NODE_OPTIONS=--max-old-space-size=384` to cap V8 old-space; this is a heap cap, not an RSS/container-memory cap. The build scripts set their own larger limit (`--max-old-space-size=768`) because the build needs more room than the running app; the build fails with heap out of memory at 384 MB. Do not set a build-time `NODE_OPTIONS` of 384 in Pxxl; if you set `NODE_OPTIONS` as a service env var for the run, keep the build step on the 768 limit from the script.
- **Recommended env vars on Pxxl:** `NODE_OPTIONS=--max-old-space-size=384` and `NEXT_TELEMETRY_DISABLED=1` for the **running** app. The start script already sets the heap cap; set `NEXT_TELEMETRY_DISABLED=1` in the Pxxl environment. Set `SQUARE_MEMORY_LOG=0` to turn off the 60-second memory log lines.
- **Health check:** `GET /healthz` returns `{"status":"ok"}`. It does not call the gateway, so use it for uptime pings.
- **Environment variables:**
  - `NEXT_PUBLIC_USE_MOCK=true` for the frontend mock API when no backend is deployed.
  - `NEXT_PUBLIC_USE_MOCK=false` to use the gateway through the same-origin `/api` proxy.
  - `GATEWAY_URL` is the server-only gateway origin (for example `https://square-gateway.onrender.com`); do not add `/v1` or expose it as a `NEXT_PUBLIC_*` variable.

Set `NEXT_PUBLIC_*` values for the build as well as the running service because
Next.js embeds public variables during the production build. `GATEWAY_URL` is
read by the server-side proxy at runtime. Mock mode defaults on outside
production and off in production; invalid `NEXT_PUBLIC_USE_MOCK` values fail
the build with an explanatory error. A real-API request without `GATEWAY_URL`
receives a `503` response.

The root `build` and `start` scripts deploy only the frontend. The frontend is
built into the default `.next` directory and started on the platform-provided
`PORT`. The dev server uses `.next-dev`; frontend local build checks instead
pair `.next-build` for build and start, and end-to-end checks use `.next-e2e`.
The health check is available at `GET /api/health` and at `GET /healthz`; both
answer without calling the gateway. The catch-all proxy forwards
`/api/*` to the gateway, adding `/v1` except for `/healthz` and `/readyz`.
Session cookies and CSRF headers are forwarded; cookie `Domain` attributes are
removed so the browser stores them for the frontend host. Responses are not
cached. OAuth start and callback redirects pass through as 302 responses with
their `Location` and separate `Set-Cookie` headers preserved; upstream redirects
are not followed by the proxy. The proxy timeout is 60 seconds. This lets the
frontend and API share a custom domain without a browser CORS dependency.

The backend API is built with `pnpm build:backend` and started with
`pnpm start:backend`. A separate outbox worker process can be started from the
same build with `pnpm start:worker`; it publishes committed domain events to
Redis Streams. Both processes require the backend environment variables and a
completed database migration. The worker does not replace the missing realtime
service or the remaining product endpoints.

For local Docker deployment, `docker compose --profile launch up --build`
starts the gateway and the separate outbox worker. The worker waits for the
gateway readiness check, which also ensures its startup migration has finished.

## Real-backend parity tests

`pnpm backend:up` starts an isolated `square-parity` Docker Compose project with
Postgres, Redis, and the gateway (published on ports 4400, 56379, and 55432),
waits for `GET /readyz`, and seeds the
deterministic login account used by the parity suite. It generates an
ephemeral JWT keypair for this test stack; no key files or `.env` files are
used. `pnpm backend:down` stops the stack while preserving its test volume.
`pnpm backend:reset` recreates that isolated volume and seed state.

Run `pnpm parity:mock` to exercise the shared login/signup suite against the
frontend mock, `pnpm parity:real` to reset the test stack and run it against the
gateway, or `pnpm parity` to run both. The real-backend test mode sets
`AUTH_TEST_MODE=true` only with `NODE_ENV=test`, where the verification code is
`123456`. Backend configuration rejects that flag in every other environment;
the production launch profile does not enable it. Never set the flag in a
deployed environment.

## Docker

From the repository root, build and run the optional image:

```sh
docker build --build-arg GIT_COMMIT="$(git rev-parse --short=7 HEAD)" -f infra/docker/frontend.Dockerfile -t square-frontend .
docker run --rm -p 8888:8888 -e PORT=8888 -e NEXT_PUBLIC_USE_MOCK=true square-frontend
```

The image uses Node 22 Alpine, installs production dependencies separately from
the build stage, and runs the frontend as a non-root user.

## Backend production deployment

The gateway (`backend/gateway`) and worker run from the same image
(`backend/gateway/Dockerfile`, `node:22-bookworm-slim`, non-root `node` user,
port 4000). The image entrypoint runs `pnpm --filter @square/gateway migrate`
then `pnpm start:backend`; the worker overrides the command with
`pnpm start:worker`.

### 1. Required infrastructure
- PostgreSQL 16+ reachable with TLS (`sslmode=require`).
- Redis 7+ reachable with TLS (`rediss://`) and Streams support.
- A container runtime/orchestrator that can run two replicas from one image
  (gateway + worker) and terminate them gracefully.
- An HTTPS edge/load balancer in front of the gateway (TLS termination).

### 2. Required environment variables
See `.env.example`. In production the config (`backend/kernel/src/config.ts`)
**fails fast** unless all of these are set: `NODE_ENV=production`,
`DATABASE_URL` (with `sslmode=require`), `REDIS_URL` (`rediss://`),
`CORS_ORIGINS` (HTTPS only), `METRICS_TOKEN` (≥32 chars),
`JWT_PUBLIC_KEY` + `JWT_PRIVATE_KEY` (Ed25519 PEM), and `AUTH_CODE_PEPPER` (≥32).
`REFRESH_TOKEN_SECRET` must also be set to a stable random value of at least 32
bytes (`openssl rand -hex 32`); keep the same value across Render deploys and
restarts. On Render, add it as a gateway environment variable alongside the JWT
keys and `AUTH_CODE_PEPPER`. Do not rotate it without planning session invalidation.
`SESSION_REFRESH_TTL_DAYS` defaults to 400 (the browser persistent-cookie cap)
and must not exceed 400. Refresh sessions slide forward on successful refreshes.
Active sessions and revocation state are stored in Postgres; Redis is not the
session source of truth, so clearing Redis does not sign users out.
Migration `0025_persistent_sessions.sql` extends unexpired sessions and records
the last fresh Google authentication. The gateway startup applies pending
migrations; for a manual Render database migration, run
`pnpm --filter @square/gateway migrate` with the gateway's Render `DATABASE_URL`
and `DIRECT_URL` environment values available.
Refresh cookies issued before this rollout retain their original browser expiry.
Users whose old cookie has already expired will need to sign in once; the next
successful refresh issues a persistent 400-day cookie.
`AUTH_DEV_BYPASS` must never be set. For Google sign-in on the gateway (Render), also set
`AUTH_GOOGLE_ENABLED=true`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and
`AUTH_REDIRECT_BASE=https://square.pxxl.click`; the redirect origin must also
appear exactly in `CORS_ORIGINS`. Email-code auth is off by default in
production (`AUTH_EMAIL_CODE_ENABLED=false`); only configure
`RESEND_API_KEY` and `RESEND_SENDER_EMAIL` if explicitly re-enabling it.

On the frontend (Pxxl), set `NEXT_PUBLIC_USE_MOCK=false` at build time and
`GATEWAY_URL=https://square-gateway.onrender.com` at runtime. The Google client
ID and secret belong only on the gateway; do not set either on Pxxl.

#### Google OAuth client setup

Create a Google OAuth 2.0 Web application client. Add the following exact
authorized redirect URIs in Google Cloud Console:

- Production: `https://square.pxxl.click/api/auth/google/callback`
- Local development: `http://localhost:3000/api/auth/google/callback`

Set the matching frontend origin as `AUTH_REDIRECT_BASE` and include it in
`CORS_ORIGINS`. In local development, use a separate OAuth client and set
`AUTH_REDIRECT_BASE=http://localhost:3000`, with the same exact localhost
origin in `CORS_ORIGINS`. Request only `openid email profile`. Google OAuth
consent-screen **Testing** mode allows up to 100 listed test users; add each
tester under Audience/Test users before they try to sign in.

Swagger is hidden in production by default. To expose it temporarily for
authorized review, set `DOCS_ENABLED=true` and either `DOCS_TOKEN` (at least
32 random characters; sent as `Authorization: Bearer <token>`) or both
`DOCS_USER` and `DOCS_PASSWORD` (HTTP Basic). On Render, set those variables
on the gateway service only, keep the secret values private, and remove them
when review is complete. Requests to `/docs` and `/openapi.json` are rate
limited and return `X-Robots-Tag: noindex, nofollow`.

### 3. Generate JWT keys securely
```sh
openssl genpkey -algorithm ed25519 -out jwt_private.pem
openssl pkey -in jwt_private.pem -pubout -out jwt_public.pem
```
Store the private key in your secret manager; inject both as env vars.

### 4. PostgreSQL
Use a managed Postgres with TLS and a connection pooler. `DATABASE_URL` points
at the pooler (transaction mode), `DIRECT_URL` at a session-mode endpoint for
migrations. Application tables live in schemas (`users`, `identity`,
`communities`, `chat`, `dm`, `assets`, `feeds`, `events`, `lists`, `boards`,
`campaigns`, `moderation`, `kernel`), not `public`.

### 5. Redis
Use a managed Redis with TLS (`rediss://`). The app uses `pg_notify` +
`LISTEN` (Postgres) for SSE and Redis for rate limiting, session deny-list, and
streams. Redis must support `EVAL` (Lua), `XADD`/`XREADGROUP`/`XACK`, and
`SET`/`GET`/`INCR`.

### 6. Run migrations
Migrations are hand-written SQL in `backend/db/migrations/`, applied in order by
`backend/gateway/src/migrate.ts`. The runner takes a Postgres advisory lock
before inspecting or applying migrations; each migration and its tracking row
commit in one transaction. If a migration fails, startup stops and the
transaction rolls back. The Docker image runs `pnpm db:migrate` before starting
the gateway. **On Render, use the Docker runtime and this repository's
`backend/gateway/Dockerfile`; leave the service Start Command empty so the
Dockerfile command is used.** That startup command is the deploy migration
step, including for Render's free instances. Set `DIRECT_URL` to the direct
TLS Postgres connection URL where available; otherwise the runner uses
`DATABASE_URL`. Do not replace the Docker command with `pnpm start:backend`
without also configuring a pre-deploy migration command.

Run manually with `pnpm db:migrate`; inspect migration state with
`pnpm db:status`. The public `/readyz` response includes the applied and
expected schema versions and pending/unknown migrations. It returns 503 when
Postgres or Redis is unavailable, or when the database migration set differs
from the image.

Migration `0027_community_images.sql` adds the community `icon_url` and
`icon_thumb_url` columns. The gateway's community image route also requires
`UPLOADS_ENABLED=true` and the existing `CLOUDINARY_CLOUD_NAME`,
`CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` settings. The documented
Render Docker startup applies migration 0027 before the gateway becomes ready.

### 7. Build the image
```sh
docker build -f backend/gateway/Dockerfile -t square-gateway .
```

### 8. Deploy the gateway
Run N gateway replicas from the image (env from your secret manager). The
container migrates-then-starts; readiness is `GET /readyz` (checks Postgres +
Redis). Liveness is `GET /healthz`.

### 9. Deploy the worker
Run the worker from the **same image** with command `pnpm start:worker`. It
relays committed outbox events to Redis Streams and recovers pending work on
restart. It must share `DATABASE_URL`/`REDIS_URL` with the gateway.

### 10. Frontend API proxy
Set `NEXT_PUBLIC_USE_MOCK=false` at **build time** and set the server-only
`GATEWAY_URL=https://square-gateway.onrender.com` at runtime. The browser only
calls the frontend's same-origin `/api` routes, so `NEXT_PUBLIC_API_URL` and
`NEXT_PUBLIC_STREAM_URL` are not used. The gateway exposes `GET /v1/stream`,
but there is no stream-ticket endpoint and the frontend has not yet been wired
to the gateway stream. The mock `/api/me/stream` route returns 404 in production;
the DM screen falls back to adaptive message polling (5 seconds while active,
backing off to 30 seconds). This is not full realtime/unread parity; keep
realtime-dependent feature rollout blocked until the authenticated stream
client and its event contracts are verified. No public stream URL is
configured.

### 11. CORS and cookies
`CORS_ORIGINS` must list the exact frontend HTTPS origins (this is the backend's
supported variable name). Cookies use
`__Host-sq` (or `__Secure-sq` with `COOKIE_DOMAIN`), `HttpOnly`, `Secure`,
`SameSite=Lax`. CSRF uses a double-submit token (`X-Square-CSRF`).

For a custom domain, point the frontend domain to the web deployment and set
its server-side `GATEWAY_URL` to the gateway's HTTPS origin. Add the exact web
origin to backend `CORS_ORIGINS`; do not set `COOKIE_DOMAIN` for a host-only
`__Host-` cookie. Verify login, refresh, logout, CSRF-protected writes, readiness,
and SSE through the frontend domain before switching traffic.

### 12. Verify health and readiness
`GET /healthz` → `{status:"ok"}`. `GET /readyz` → 200 only when Postgres and
Redis are reachable and the database has exactly the image's migration set;
otherwise it returns 503 with schema version and migration details.
`GET /metrics` is protected by `METRICS_TOKEN`.

### 13. Monitor logs and metrics
Structured JSON logs with request ids (`X-Request-Id`); auth/cookie/url headers
are redacted. Prometheus metrics at `/metrics` (`square_http_requests_total`,
`square_http_request_duration_seconds`).

### 14. Rollback
Redeploy the previous image tag. Migrations are forward-only and transactional;
rolling back the image does not revert schema. Restore the DB from backup if a
migration must be undone.

### 15. Backup and restore
Use your Postgres provider's PITR/backup. Test restores regularly. The
`kernel.schema_migrations` table tracks applied migrations; a restored backup
must be consistent with the image's migration set.

### Remaining work before production
Uploads (Cloudinary signing) are not implemented — keep `UPLOADS_ENABLED=false`.
Several blueprint routes and full launch-profile behavior remain incomplete (see
`docs/parity-matrix.md`). No CD pipeline exists; deploy via your orchestrator.
External dependencies (Resend, Cloudinary, managed Postgres/Redis TLS) must be
verified in your environment.
