# Build from the repo root:
#   docker build -f apps/frontend/Dockerfile -t sanchitra-frontend .
# No VITE_* build args: production uses same-origin /api and /ws (see nginx.conf.template).

# ---------- Build stage ----------
FROM node:22-bookworm-slim AS builder

WORKDIR /app

# Toolchain for optional native addons (e.g. ws -> bufferutil) pulled in by the
# install. Build stage only; it is not part of the final nginx image.
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

# Enable pnpm through Corepack (version comes from package.json "packageManager")
RUN corepack enable

# Workspace config + package manifests first, so the install layer is cached
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/frontend/package.json ./apps/frontend/package.json
COPY apps/http/package.json ./apps/http/package.json
COPY apps/ws/package.json ./apps/ws/package.json
COPY packages/db/package.json ./packages/db/package.json
COPY packages/schemas/package.json ./packages/schemas/package.json
COPY packages/typescript-config ./packages/typescript-config

# Install only what the frontend (and its workspace deps) needs
RUN pnpm install --frozen-lockfile --filter "frontend..."

# Source code
COPY packages/schemas ./packages/schemas
COPY apps/frontend ./apps/frontend

# "frontend..." builds workspace dependencies (@repo/schemas) first, then the frontend
RUN pnpm --filter "frontend..." build

# ---------- Production stage ----------
FROM nginx:alpine AS production

# Upstreams for the reverse proxy (override at runtime if service names differ)
ENV API_UPSTREAM=http://http:3000 \
    WS_UPSTREAM=http://ws:8080

COPY apps/frontend/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=builder /app/apps/frontend/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
