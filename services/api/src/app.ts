import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express, type RequestHandler } from "express";
import helmet from "helmet";
import { UAE_DEFAULTS, type HealthResponse } from "@flowpilot/shared-types";
import { authRouter } from "./auth/auth.routes.js";
import { AuthService, type AuthSettings } from "./auth/auth.service.js";
import { authenticate } from "./http/authenticate.js";
import { errorHandler, notFoundHandler } from "./http/errors.js";
import { byBodyEmail, byIp, rateLimit, type RateLimiter } from "./http/rate-limit.js";
import { meRouter } from "./routes/me.routes.js";

const MINUTE = 60_000;

interface Limit {
  limit: number;
  windowMs: number;
}

export interface RateLimitSettings {
  /** Brute force from one client, across many accounts. */
  loginPerIp: Limit;
  /** Brute force against one account, from many clients. */
  loginPerEmail: Limit;
  registerPerIp: Limit;
  refreshPerIp: Limit;
  /** Authenticated API traffic per user (database-design.md §4). */
  apiPerUser: Limit;
}

export const DEFAULT_RATE_LIMITS: RateLimitSettings = {
  loginPerIp: { limit: 30, windowMs: 15 * MINUTE },
  loginPerEmail: { limit: 10, windowMs: 15 * MINUTE },
  registerPerIp: { limit: 10, windowMs: 60 * MINUTE },
  refreshPerIp: { limit: 120, windowMs: MINUTE },
  apiPerUser: { limit: 300, windowMs: MINUTE },
};

export interface AppConfig {
  corsOrigin: string;
  /** Readiness probe for dependencies (MongoDB, Redis). Omitted means "nothing to check". */
  isReady?: () => Promise<boolean>;
  auth: AuthSettings & { cookieSecure: boolean };
  rateLimiter: RateLimiter;
  rateLimits?: Partial<RateLimitSettings>;
  /** Express "trust proxy": hops of reverse proxies whose X-Forwarded-For to trust for req.ip. */
  trustProxy?: number | false;
}

export function createApp(config: AppConfig): Express {
  const app = express();
  const limits = { ...DEFAULT_RATE_LIMITS, ...config.rateLimits };
  const limit = (name: string, l: Limit, key: Parameters<typeof rateLimit>[1][number]["key"]) =>
    rateLimit(config.rateLimiter, [{ name, ...l, key }]);

  app.disable("x-powered-by");
  // Without a trusted proxy count, req.ip is the socket address and X-Forwarded-For is ignored,
  // so clients cannot spoof their IP to dodge per-IP rate limits.
  app.set("trust proxy", config.trustProxy ?? false);
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin, credentials: true }));
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  const healthHandler = (_req: express.Request, res: express.Response<HealthResponse>) => {
    res.status(200).json({
      status: "ok",
      service: "flowpilot-api",
      timestamp: new Date().toISOString(),
      defaults: {
        currency: UAE_DEFAULTS.currency,
        timezone: UAE_DEFAULTS.timezone,
      },
    });
  };

  // Liveness: the process is up. Readiness: its dependencies are reachable.
  const readyHandler = async (_req: express.Request, res: express.Response) => {
    const ready = config.isReady ? await config.isReady() : true;
    res.status(ready ? 200 : 503).json({ status: ready ? "ready" : "unavailable" });
  };

  app.get("/health", healthHandler);
  app.get("/api/health", healthHandler);
  app.get("/health/ready", readyHandler);
  app.get("/api/health/ready", readyHandler);

  // ---- Public auth endpoints, rate limited before any password hashing happens ----
  app.post(
    "/api/auth/login",
    rateLimit(config.rateLimiter, [
      { name: "login:ip", ...limits.loginPerIp, key: byIp },
      { name: "login:email", ...limits.loginPerEmail, key: byBodyEmail },
    ]),
  );
  app.post("/api/auth/register", limit("register:ip", limits.registerPerIp, byIp));
  app.post("/api/auth/refresh", limit("refresh:ip", limits.refreshPerIp, byIp));
  app.use(
    "/api/auth",
    authRouter(new AuthService(config.auth), { cookieSecure: config.auth.cookieSecure }),
  );

  // ---- Authenticated API: every router below gets the verified req.auth context ----
  const protectedApi: RequestHandler[] = [
    authenticate(config.auth),
    limit("api:user", limits.apiPerUser, (req) =>
      req.auth ? `${String(req.auth.tenantId)}:${String(req.auth.userId)}` : null,
    ),
  ];
  app.use("/api/me", ...protectedApi, meRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
