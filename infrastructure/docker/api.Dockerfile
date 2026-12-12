FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared-types/package.json packages/shared-types/
COPY services/api/package.json services/api/

RUN npm ci --workspace=@flowpilot/shared-types --workspace=@flowpilot/api --include-workspace-root=false || npm install

COPY packages/shared-types packages/shared-types
COPY services/api services/api

RUN npm --workspace=@flowpilot/shared-types run build && npm --workspace=@flowpilot/api run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/shared-types/package.json ./packages/shared-types/
COPY --from=builder /app/packages/shared-types/dist ./packages/shared-types/dist
COPY --from=builder /app/services/api/package.json ./services/api/
COPY --from=builder /app/services/api/dist ./services/api/dist

EXPOSE 4000
CMD ["node", "services/api/dist/server.js"]
