import { createApp, type AppConfig } from "../../src/app.js";

export const TEST_AUTH = {
  accessSecret: "test-access-secret-0123456789abcdef0123456789",
  refreshSecret: "test-refresh-secret-0123456789abcdef012345678",
  accessTokenTtlSeconds: 900,
  refreshTokenTtlDays: 7,
  sessionMaxAgeDays: 30,
  cookieSecure: false,
} satisfies AppConfig["auth"];

export function testApp(overrides: Partial<AppConfig> = {}) {
  return createApp({ corsOrigin: "http://localhost:5173", auth: TEST_AUTH, ...overrides });
}
