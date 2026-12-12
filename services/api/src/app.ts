import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { UAE_DEFAULTS, type HealthResponse } from "@flowpilot/shared-types";
import { authRouter } from "./auth/auth.routes.js";
import { AuthService, type AuthSettings } from "./auth/auth.service.js";
import { errorHandler, notFoundHandler } from "./http/errors.js";

export interface AppConfig {
  corsOrigin: string;
  /** Readiness probe for dependencies (e.g. MongoDB). Omitted means "no dependencies to check". */
  isReady?: () => Promise<boolean>;
  auth: AuthSettings & { cookieSecure: boolean };
}

export function createApp(config: AppConfig): Express {
  const app = express();

  app.disable("x-powered-by");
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

  app.use(
    "/api/auth",
    authRouter(new AuthService(config.auth), { cookieSecure: config.auth.cookieSecure }),
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
