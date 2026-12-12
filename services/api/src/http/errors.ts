import type { ApiErrorResponse } from "@flowpilot/shared-types";
import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";

/** An error that is safe to show the client: status, stable code, human message. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

function send(res: Parameters<ErrorRequestHandler>[2], status: number, body: ApiErrorResponse) {
  res.status(status).json(body);
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  send(res, 404, { error: { code: "NOT_FOUND", message: "Route not found" } });
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    send(res, err.status, {
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
    return;
  }
  if (err instanceof ZodError) {
    // Paths and messages only: never echo submitted values (they may be passwords).
    const details = err.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    send(res, 400, { error: { code: "VALIDATION_ERROR", message: "Invalid request", details } });
    return;
  }
  const e = err as { type?: string; status?: number; code?: number };
  if (e.type === "entity.parse.failed") {
    send(res, 400, { error: { code: "INVALID_JSON", message: "Malformed JSON body" } });
    return;
  }
  if (e.type === "entity.too.large") {
    send(res, 413, { error: { code: "PAYLOAD_TOO_LARGE", message: "Request body too large" } });
    return;
  }
  console.error("[flowpilot-api] unhandled error", err);
  send(res, 500, { error: { code: "INTERNAL_ERROR", message: "Something went wrong" } });
};
