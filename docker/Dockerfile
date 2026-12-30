# Multi-stage build for md-topo-studio (NestJS + React SPA)
# Build context must be the parent directory containing both `md-topo/` and `md-topo-studio/`
# Example:
#   docker compose -f md-topo-studio/docker/docker-compose.yml up -d --build

FROM node:24-alpine AS builder
WORKDIR /workspace

# 1. Build md-topo engine library
COPY md-topo/package.json md-topo/package-lock.json ./md-topo/
RUN npm --prefix md-topo ci --ignore-scripts
COPY md-topo ./md-topo
RUN npm --prefix md-topo run build:lib

# 2. Build React frontend
COPY md-topo-studio/client/package.json ./md-topo-studio/client/
RUN npm --prefix md-topo-studio/client install
COPY md-topo-studio/client ./md-topo-studio/client
RUN npm --prefix md-topo-studio/client run build

# 3. Build NestJS backend
COPY md-topo-studio/server/package.json ./md-topo-studio/server/
RUN npm --prefix md-topo-studio/server install
COPY md-topo-studio/server ./md-topo-studio/server
RUN npm --prefix md-topo-studio/server run build

# 4. Production runtime
FROM node:24-alpine AS runtime
WORKDIR /workspace/md-topo-studio/server
ENV NODE_ENV=production
ENV PORT=3001
ENV STATIC_CLIENT_DIR=/workspace/md-topo-studio/client/dist
ENV DSL_SPEC_PATH=/workspace/md-topo/docs/DSL_SPEC.md

COPY --from=builder /workspace/md-topo/package.json /workspace/md-topo/package.json
COPY --from=builder /workspace/md-topo/dist-lib /workspace/md-topo/dist-lib
COPY --from=builder /workspace/md-topo/docs/DSL_SPEC.md /workspace/md-topo/docs/DSL_SPEC.md
COPY --from=builder /workspace/md-topo/node_modules /workspace/md-topo/node_modules

COPY --from=builder /workspace/md-topo-studio/server/package.json /workspace/md-topo-studio/server/package.json
COPY --from=builder /workspace/md-topo-studio/server/dist /workspace/md-topo-studio/server/dist
COPY --from=builder /workspace/md-topo-studio/server/node_modules /workspace/md-topo-studio/server/node_modules

COPY --from=builder /workspace/md-topo-studio/client/dist /workspace/md-topo-studio/client/dist

EXPOSE 3001
CMD ["node", "dist/main.js"]
