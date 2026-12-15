FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable
WORKDIR /app

FROM base AS build
ARG GIT_COMMIT
ENV GIT_COMMIT=$GIT_COMMIT
ARG BUILD_NODE_OPTIONS=--max-old-space-size=768
ENV NODE_OPTIONS=$BUILD_NODE_OPTIONS
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY tsconfig.base.json ./
COPY frontend/package.json frontend/package.json
COPY shared/package.json shared/package.json
COPY frontend frontend
COPY shared shared
COPY scripts/pwa-precache.mjs scripts/build-version.mjs scripts/
RUN pnpm install --frozen-lockfile
RUN pnpm build:frontend

FROM base AS production-deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY frontend/package.json frontend/package.json
COPY shared/package.json shared/package.json
COPY shared shared
RUN pnpm install --prod --filter @square/frontend... --frozen-lockfile

FROM node:22-alpine AS runner
ARG GIT_COMMIT
ENV NODE_ENV=production
# Heap cap for the RUNNING app only; the build stage above uses 768.
ENV NODE_OPTIONS=--max-old-space-size=384
ENV NEXT_TELEMETRY_DISABLED=1
ENV GIT_COMMIT=$GIT_COMMIT
ENV HOSTNAME=0.0.0.0
ENV PORT=8888
WORKDIR /app
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs
COPY --from=production-deps --chown=nextjs:nodejs /app/node_modules ./node_modules
COPY --from=production-deps --chown=nextjs:nodejs /app/frontend/node_modules ./frontend/node_modules
COPY --from=production-deps --chown=nextjs:nodejs /app/frontend/package.json ./frontend/package.json
COPY --from=build --chown=nextjs:nodejs /app/frontend/next.config.mjs ./frontend/next.config.mjs
COPY --from=build --chown=nextjs:nodejs /app/scripts/build-version.mjs ./scripts/build-version.mjs
COPY --from=production-deps --chown=nextjs:nodejs /app/shared ./shared
# Standalone output: copies the standalone tree (server.js at frontend/server.js
# inside it), plus .next/static and public. build:prod uses the default distDir
# ".next", so these paths match the standalone server (it looks for
# frontend/.next/static).
COPY --from=build --chown=nextjs:nodejs /app/frontend/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/frontend/.next/static ./frontend/.next/static
COPY --from=build --chown=nextjs:nodejs /app/frontend/public ./frontend/public
USER nextjs
EXPOSE 8888
CMD ["node", "frontend/server.js"]
