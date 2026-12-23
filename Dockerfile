# syntax=docker/dockerfile:1.7
#
# Railway (or any host): always-on scrape worker — same loop the bot used.
# Web catalog stays on Vercel; this container only runs worker/scrapeLoop.js.

FROM node:26-alpine AS deps
WORKDIR /app
ENV NPM_CONFIG_PRODUCTION=true NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:26-alpine AS runtime
WORKDIR /app
RUN apk add --no-cache tzdata && \
    cp /usr/share/zoneinfo/Asia/Jerusalem /etc/localtime && \
    echo "Asia/Jerusalem" > /etc/timezone
ENV NODE_ENV=production TZ=Asia/Jerusalem
COPY --from=deps /app/node_modules ./node_modules
COPY --chown=node:node . .
USER node
EXPOSE 8080
CMD ["node", "worker/scrapeLoop.js"]