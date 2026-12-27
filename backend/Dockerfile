FROM node:20-bookworm-slim AS build
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM node:20-bookworm-slim
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY --from=build /app/.medusa ./.medusa
COPY --from=build /app/medusa-config.ts /app/tsconfig.json ./
COPY --from=build /app/src ./src
# This service is a production commerce API. Fail closed if required
# durable services (Postgres/Redis) or strong secrets are not configured.
ENV NODE_ENV=production
EXPOSE 10000
CMD ["sh", "-c", "NODE_ENV=production pnpm start"]
