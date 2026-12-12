import { describe, expect, it } from "vitest";
import { loadEnv } from "../src/config/env.js";

const strong = (c: string) => c.repeat(40);

describe("loadEnv", () => {
  it("defaults to development with non-secure cookies and 15-minute access tokens", () => {
    const env = loadEnv({});
    expect(env.NODE_ENV).toBe("development");
    expect(env.COOKIE_SECURE).toBe(false);
    expect(env.ACCESS_TOKEN_TTL_SECONDS).toBe(900);
  });

  it("rejects secrets shorter than 32 characters", () => {
    expect(() => loadEnv({ JWT_ACCESS_SECRET: "x".repeat(31) })).toThrow(/JWT_ACCESS_SECRET/);
  });

  it("refuses placeholder secrets in production", () => {
    expect(() => loadEnv({ NODE_ENV: "production" })).toThrow(/placeholder secret in production/);
  });

  it("requires distinct access and refresh secrets in production", () => {
    expect(() =>
      loadEnv({
        NODE_ENV: "production",
        JWT_ACCESS_SECRET: strong("a"),
        JWT_REFRESH_SECRET: strong("a"),
        INTERNAL_SERVICE_TOKEN: strong("i"),
      }),
    ).toThrow(/must differ/);
  });

  it("defaults cookies to Secure in production, overridable explicitly", () => {
    const prod = {
      NODE_ENV: "production",
      JWT_ACCESS_SECRET: strong("a"),
      JWT_REFRESH_SECRET: strong("r"),
      INTERNAL_SERVICE_TOKEN: strong("i"),
    };
    expect(loadEnv(prod).COOKIE_SECURE).toBe(true);
    expect(loadEnv({ ...prod, COOKIE_SECURE: "false" }).COOKIE_SECURE).toBe(false);
  });

  it("rejects a sliding refresh lifetime longer than the absolute session cap", () => {
    expect(() => loadEnv({ REFRESH_TOKEN_TTL_DAYS: "20", SESSION_MAX_AGE_DAYS: "10" })).toThrow(
      /must not exceed SESSION_MAX_AGE_DAYS/,
    );
  });
});
