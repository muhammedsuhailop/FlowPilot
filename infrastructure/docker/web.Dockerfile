FROM node:22-alpine
WORKDIR /app

COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared-types/package.json packages/shared-types/
COPY apps/web/package.json apps/web/

RUN npm install

COPY packages/shared-types packages/shared-types
COPY apps/web apps/web

RUN npm --workspace=@flowpilot/shared-types run build

EXPOSE 5173
CMD ["npm", "--workspace=@flowpilot/web", "run", "dev", "--", "--host", "0.0.0.0", "--port", "5173"]
