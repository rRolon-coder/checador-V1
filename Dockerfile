FROM node:24-bookworm-slim AS base
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/backend/package.json apps/backend/
COPY packages/contracts/package.json packages/contracts/
FROM base AS deps
RUN npm ci -w @checador/backend -w @checador/contracts --omit=dev --no-audit --no-fund
FROM base AS build
RUN npm ci --include-workspace-root -w @checador/backend -w @checador/contracts --no-audit --no-fund
COPY packages/contracts packages/contracts
COPY apps/backend/src apps/backend/src
COPY apps/backend/tsconfig.json apps/backend/
RUN npm run build -w @checador/contracts -w @checador/backend
RUN find apps/backend/dist packages/contracts/dist -type f \( -name '*.map' -o -name '*.test.js' \) -delete

FROM node:24-bookworm-slim AS runtime
WORKDIR /app/apps/backend
COPY --from=deps /app/node_modules /app/node_modules
COPY --from=build /app/packages/contracts/package.json /app/packages/contracts/
COPY --from=build /app/packages/contracts/dist /app/packages/contracts/dist
COPY --from=build /app/apps/backend/package.json ./
COPY --from=build /app/apps/backend/dist dist
ENV NODE_ENV=production
USER node
CMD ["node","dist/server.js"]

FROM runtime AS tools
COPY apps/backend/drizzle drizzle
CMD ["node","dist/db/migrate.js"]

FROM runtime AS production
