import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadDotenv } from "dotenv";
import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { connectDatabase, disconnectDatabase, isDatabaseReady } from "./db/connection.js";

// Load the monorepo root .env (services/api/{src,dist} -> repo root). A missing file is a
// no-op, so containers rely solely on real environment variables.
loadDotenv({ path: resolve(dirname(fileURLToPath(import.meta.url)), "../../../.env") });

async function main(): Promise<void> {
  const env = loadEnv();

  await connectDatabase(env.MONGO_URI);
  console.log("[flowpilot-api] connected to MongoDB");

  const app = createApp({ corsOrigin: env.CORS_ORIGIN, isReady: isDatabaseReady });
  const server = app.listen(env.API_PORT, () => {
    console.log(`[flowpilot-api] listening on http://localhost:${env.API_PORT}`);
  });

  const shutdown = (signal: string) => {
    console.log(`[flowpilot-api] ${signal} received, shutting down`);
    server.close(() => {
      disconnectDatabase()
        .catch((err: unknown) => console.error("[flowpilot-api] disconnect failed", err))
        .finally(() => process.exit(0));
    });
  };
  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err: unknown) => {
  console.error("[flowpilot-api] failed to start", err);
  process.exit(1);
});
