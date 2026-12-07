# Build from the repo root:
#   docker build -f apps/http/Dockerfile -t sanchitra-http .

FROM node:22-bookworm-slim AS base
WORKDIR /app
# openssl: required by Prisma's query engine on Debian slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
RUN corepack enable

# Manifests shared by the install stages
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/frontend/package.json ./apps/frontend/package.json
COPY apps/http/package.json ./apps/http/package.json
COPY apps/ws/package.json ./apps/ws/package.json
COPY packages/db/package.json ./packages/db/package.json
COPY packages/schemas/package.json ./packages/schemas/package.json
COPY packages/typescript-config ./packages/typescript-config

# Toolchain for native addons (bcrypt/bufferutil fall back to compiling).
# Only the stages below use it; the final image does not.
FROM base AS build-base
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

# ---------- Build stage: compile TypeScript ----------
FROM build-base AS builder
RUN pnpm install --frozen-lockfile --filter "http..." --filter .

COPY packages/db ./packages/db
COPY packages/schemas ./packages/schemas
COPY apps/http ./apps/http

RUN pnpm --filter @repo/db exec prisma generate
RUN pnpm --filter "http..." build

# ---------- Production deps + compiled output ----------
FROM build-base AS prod
ENV NODE_ENV=production
# Production dependencies only (no TypeScript, no @types, no other apps)
RUN pnpm install --frozen-lockfile --prod --filter "http..."

# Compiled output only; the Prisma schema + migrations travel with @repo/db
COPY --from=builder /app/packages/db/dist ./packages/db/dist
COPY --from=builder /app/packages/db/prisma ./packages/db/prisma
COPY --from=builder /app/packages/schemas/dist ./packages/schemas/dist
COPY --from=builder /app/apps/http/dist ./apps/http/dist

# Generate the Prisma client against the production node_modules
RUN pnpm --filter @repo/db exec prisma generate

# ---------- Runtime stage (no compilers) ----------
FROM base AS runtime
ENV NODE_ENV=production
COPY --from=prod --chown=node:node /app ./
USER node
WORKDIR /app/apps/http
EXPOSE 3000
CMD ["node", "dist/index.js"]
