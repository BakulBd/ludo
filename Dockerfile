# BuildKit sets BUILDPLATFORM; the default keeps the legacy builder working.
ARG BUILDPLATFORM=linux/amd64
# Build stage: type-check, build the web client and bundle the server and history worker.
FROM --platform=$BUILDPLATFORM node:25-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json ./
COPY web ./web
COPY docs/discord/preview.mp4 docs/discord/orbit_ludo.png ./docs/discord/
COPY shared ./shared
COPY server ./server
RUN npm run build && npm run bundle

# Runtime: plain Alpine plus only the Node binary. No npm, headers or node_modules.
# node:sqlite is built into Node, so the bundled server needs nothing else.
FROM node:25-alpine AS node
FROM alpine:3.22
RUN apk add --no-cache libstdc++ libgcc && adduser -D -u 1000 node && mkdir /data && chown node:node /data
COPY --from=node /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
ENV NODE_ENV=production PORT=3000 DB_PATH=/data/orbit.sqlite
COPY --from=build /app/dist/server.mjs /app/dist/history-worker.mjs ./
COPY --from=build /app/web/dist ./web/dist
COPY deploy/backup.mjs deploy/password.mjs ./deploy/
COPY deploy/vps ./deploy/vps
ARG REVISION=dev
LABEL org.opencontainers.image.source=https://github.com/BakulBd/ludo \
      org.opencontainers.image.title="Orbit Ludo" \
      org.opencontainers.image.revision=$REVISION
ENV REVISION=$REVISION
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=4s --start-period=8s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
# A heap cap keeps memory predictable next to other apps on the same VPS.
CMD ["node","--max-old-space-size=112","--max-semi-space-size=4","server.mjs"]
