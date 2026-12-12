import { createApp, type AppConfig, type RateLimitSettings } from "../../src/app.js";
import { MemoryRateLimiter } from "../../src/http/rate-limit.js";

export const TEST_AUTH = {
  accessSecret: "test-access-secret-0123456789abcdef0123456789",
  refreshSecret: "test-refresh-secret-0123456789abcdef012345678",
  accessTokenTtlSeconds: 900,
  refreshTokenTtlDays: 7,
  sessionMaxAgeDays: 30,
  cookieSecure: false,
} satisfies AppConfig["auth"];

const unlimited = { limit: 1_000_000, windowMs: 60_000 };

/** Effectively disabled, so functional tests are not throttled; rate-limit tests override. */
export const NO_RATE_LIMITS: RateLimitSettings = {
  loginPerIp: unlimited,
  loginPerEmail: unlimited,
  registerPerIp: unlimited,
  refreshPerIp: unlimited,
  invitePerIp: unlimited,
  apiPerUser: unlimited,
};

export function testApp(overrides: Partial<AppConfig> = {}) {
  return createApp({
    corsOrigin: "http://localhost:5173",
    auth: TEST_AUTH,
    invites: { appBaseUrl: "http://localhost:5173", ttlHours: 72 },
    rateLimiter: new MemoryRateLimiter(),
    rateLimits: NO_RATE_LIMITS,
    ...overrides,
  });
}
