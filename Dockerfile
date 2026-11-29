FROM node:22-bookworm-slim AS builder

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src
RUN npm run build

FROM node:22-bookworm-slim AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV SERVE_STATIC=true
ENV HOST=0.0.0.0
ENV PORT=8787
ENV CAFE_DATABASE_PATH=/var/data/cafe-platform.sqlite
ENV UPLOADS_DIRECTORY=/var/data/uploads

COPY package.json package-lock.json ./
COPY server ./server
COPY scripts ./scripts
COPY --from=builder /app/dist ./dist

RUN mkdir -p /var/data/uploads && chown -R node:node /app /var/data

USER node
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8787) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "--experimental-sqlite", "server/server.mjs"]
