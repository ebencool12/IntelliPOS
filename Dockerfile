# syntax=docker/dockerfile:1.4
# ==============================================================================
# Enterprise Production Multi-Stage Dockerfile
# Optimized for High-Performance, Minimal Attack Surface & Multi-AZ Orchestration
# ==============================================================================

# ------------------------------------------------------------------------------
# Stage 1: Build Frontend Single Page Application
# ------------------------------------------------------------------------------
FROM node:20-alpine AS frontend-builder
WORKDIR /app/frontend

COPY frontend/package*.json ./
RUN npm ci --prefer-offline --no-audit

COPY frontend/ ./
RUN npm run build

# ------------------------------------------------------------------------------
# Stage 2: Production Backend & Runtime Dependencies
# ------------------------------------------------------------------------------
FROM node:20-bookworm-slim AS runtime

# Install native dependencies required for better-sqlite3 and process supervision
RUN apt-get update && apt-get install -y --no-install-recommends \
    tini \
    curl \
    python3 \
    make \
    g++ \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Set production environment
ENV NODE_ENV=production \
    PORT=5050 \
    DB_READ_REPLICAS=1 \
    WORKERS_COUNT=1

# Copy backend package manifests and install production dependencies
COPY backend/package*.json ./backend/
RUN cd backend && npm ci --only=production --prefer-offline --no-audit

# Copy application source code
COPY backend ./backend
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

# Create runtime directories for data persistence and cluster logs
RUN mkdir -p /app/backend/data /app/logs && \
    chown -R node:node /app

# Switch to non-root user for enterprise container security hardening
USER node

# Expose API and Metrics port
EXPOSE 5050

# Native container healthcheck using liveness endpoint
HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD sh -c 'curl -f http://localhost:${PORT:-5050}/livez || exit 1'

# Process management via Tini for graceful zombie process reaping and signal handling
ENTRYPOINT ["/usr/bin/tini", "--"]

# Start Enterprise Cluster Orchestrator with zero-downtime rolling reload support
CMD ["node", "backend/src/cluster.js"]
