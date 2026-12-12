import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { loadEnv } from "../src/config/env.js";

describe("flowpilot-api health & env", () => {
  it("returns 200 with UAE defaults on GET /health", async () => {
    const app = createApp({ corsOrigin: "http://localhost:5173" });
    const res = await request(app).get("/health");

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(res.body.service).toBe("flowpilot-api");
    expect(res.body.defaults).toEqual({
      currency: "AED",
      timezone: "Asia/Dubai",
    });
  });

  it("rejects short JWT secrets in env validation", () => {
    expect(() =>
      loadEnv({
        JWT_ACCESS_SECRET: "too-short",
      }),
    ).toThrow(/Invalid API environment configuration/);
  });
});
