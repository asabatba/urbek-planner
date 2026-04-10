FROM node:24-alpine AS build

WORKDIR /app
ENV NODE_ENV=production

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY tsconfig.json vite.config.ts index.html ./
COPY public ./public
COPY src ./src

RUN corepack enable && pnpm install --frozen-lockfile
RUN pnpm run build:client

FROM caddy:2-alpine

COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv

EXPOSE 80

CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
