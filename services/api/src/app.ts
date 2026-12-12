import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { UAE_DEFAULTS, type HealthResponse } from "@flowpilot/shared-types";

export interface AppConfig {
  corsOrigin: string;
}

export function createApp(config: AppConfig): Express {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin, credentials: true }));
  app.use(express.json({ limit: "1mb" }));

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

  app.get("/health", healthHandler);
  app.get("/api/health", healthHandler);

  return app;
}
