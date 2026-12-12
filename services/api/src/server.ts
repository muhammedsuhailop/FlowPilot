import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadDotenv } from "dotenv";
import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";

// Load the monorepo root .env (services/api/{src,dist} -> repo root). A missing file is a
// no-op, so containers rely solely on real environment variables.
loadDotenv({ path: resolve(dirname(fileURLToPath(import.meta.url)), "../../../.env") });

const env = loadEnv();
const app = createApp({ corsOrigin: env.CORS_ORIGIN });

app.listen(env.API_PORT, () => {
  console.log(`[flowpilot-api] listening on http://localhost:${env.API_PORT}`);
});
