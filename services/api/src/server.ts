import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadDotenv } from "dotenv";
import { Redis } from "ioredis";
import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { connectDatabase, disconnectDatabase, isDatabaseReady } from "./db/connection.js";
import { RedisRateLimiter } from "./http/rate-limit.js";

// Load the monorepo root .env (services/api/{src,dist} -> repo root). A missing file is a
// no-op, so containers rely solely on real environment variables.
loadDotenv({ path: resolve(dirname(fileURLToPath(import.meta.url)), "../../../.env") });

async function main(): Promise<void> {
  const env = loadEnv();

  await connectDatabase(env.MONGO_URI);
  console.log("[flowpilot-api] connected to MongoDB");

  // Fail fast at startup; afterwards commands fail immediately instead of queueing while Redis is
  // down, so the rate limiter can fail open and readiness can report the outage.
  const redis = new Redis(env.REDIS_URL, {
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
  });
  redis.on("error", (err: Error) => console.error("[flowpilot-api] redis error:", err.message));
  await redis.connect();
  console.log("[flowpilot-api] connected to Redis");

  const isRedisReady = async () => {
    try {
      return (await redis.ping()) === "PONG";
    } catch {
      return false;
    }
  };

  const app = createApp({
    corsOrigin: env.CORS_ORIGIN,
    isReady: async () => (await Promise.all([isDatabaseReady(), isRedisReady()])).every(Boolean),
    rateLimiter: new RedisRateLimiter(redis),
    invites: { appBaseUrl: env.APP_BASE_URL, ttlHours: env.INVITE_TTL_HOURS },
    trustProxy: env.TRUST_PROXY_HOPS > 0 ? env.TRUST_PROXY_HOPS : false,
    auth: {
      accessSecret: env.JWT_ACCESS_SECRET,
      refreshSecret: env.JWT_REFRESH_SECRET,
      accessTokenTtlSeconds: env.ACCESS_TOKEN_TTL_SECONDS,
      refreshTokenTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
      sessionMaxAgeDays: env.SESSION_MAX_AGE_DAYS,
      cookieSecure: env.COOKIE_SECURE,
    },
  });
  const server = app.listen(env.API_PORT, () => {
    console.log(`[flowpilot-api] listening on http://localhost:${env.API_PORT}`);
  });

  const shutdown = (signal: string) => {
    console.log(`[flowpilot-api] ${signal} received, shutting down`);
    server.close(() => {
      Promise.all([disconnectDatabase(), redis.quit()])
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
