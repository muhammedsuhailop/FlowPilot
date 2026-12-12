import "dotenv/config";
import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";

const env = loadEnv();
const app = createApp({ corsOrigin: env.CORS_ORIGIN });

app.listen(env.API_PORT, () => {
  console.log(`[flowpilot-api] listening on http://localhost:${env.API_PORT}`);
});
