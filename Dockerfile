# One container: the API serves the built client too.
#   docker compose up --build   →  http://localhost:8787
# SQLite database and photos live in /data (a named volume, see docker-compose.yml).

FROM node:24-slim AS client
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

FROM node:24-slim
ENV NODE_ENV=production \
    PORT=8787 \
    DATA_DIR=/data \
    STATIC_DIR=/app/client/dist
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev
# Node 24 runs the TypeScript sources directly (type stripping); no build step.
COPY server/src ./src
COPY server/seed ./seed
COPY --from=client /app/client/dist /app/client/dist
# Created here and owned by `node`, so a fresh named volume inherits the ownership.
RUN mkdir -p /data/uploads && chown -R node:node /data
USER node
VOLUME /data
EXPOSE 8787
CMD ["node", "src/index.ts"]
