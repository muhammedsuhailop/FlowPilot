import express from "express";
import { Redis } from "ioredis";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { errorHandler } from "../src/http/errors.js";
import {
  MemoryRateLimiter,
  RedisRateLimiter,
  hashKey,
  rateLimit,
  type RateLimiter,
} from "../src/http/rate-limit.js";
import { OrganizationModel } from "../src/models/organization.model.js";
import { SessionModel } from "../src/models/session.model.js";
import { UserModel } from "../src/models/user.model.js";
import { NO_RATE_LIMITS, testApp } from "./helpers/app.js";
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from "./helpers/mongo.js";

const PASSWORD = "correct horse battery staple";

describe("MemoryRateLimiter", () => {
  it("counts per key within a fixed window and resets in the next one", async () => {
    let now = 1_000_000;
    const limiter = new MemoryRateLimiter(() => now);
    expect((await limiter.hit("k", 60_000)).count).toBe(1);
    expect((await limiter.hit("k", 60_000)).count).toBe(2);
    expect((await limiter.hit("other", 60_000)).count).toBe(1);
    now += 60_000;
    expect((await limiter.hit("k", 60_000)).count).toBe(1);
  });

  it("reports the time left in the window", async () => {
    const limiter = new MemoryRateLimiter(() => 90_000);
    expect((await limiter.hit("k", 60_000)).resetMs).toBe(30_000);
  });
});

describe("rateLimit middleware", () => {
  function appWith(limiter: RateLimiter, limit: number) {
    const app = express();
    app.get(
      "/x",
      rateLimit(limiter, [{ name: "t", limit, windowMs: 60_000, key: () => "id" }]),
      (_q, r) => {
        r.sendStatus(204);
      },
    );
    app.use(errorHandler);
    return app;
  }

  it("answers 429 with Retry-After once the limit is exceeded", async () => {
    const app = appWith(new MemoryRateLimiter(), 2);
    expect((await request(app).get("/x")).status).toBe(204);
    expect((await request(app).get("/x")).status).toBe(204);
    const res = await request(app).get("/x");
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe("RATE_LIMITED");
    expect(Number(res.headers["retry-after"])).toBeGreaterThan(0);
  });

  it("fails open when the limiter is unavailable", async () => {
    const broken: RateLimiter = { hit: () => Promise.reject(new Error("redis down")) };
    const app = appWith(broken, 0);
    expect((await request(app).get("/x")).status).toBe(204);
  });

  it("never puts raw emails into limiter keys", () => {
    expect(hashKey("a@b.test")).not.toContain("@");
    expect(hashKey("a@b.test")).toHaveLength(32);
  });
});

describe("auth endpoint rate limits", () => {
  beforeAll(async () => {
    await startTestDatabase();
    await Promise.all([OrganizationModel.init(), UserModel.init(), SessionModel.init()]);
  });
  afterAll(stopTestDatabase);
  beforeEach(clearTestDatabase);

  const login = (app: express.Express, email: string, password = "wrong password here") =>
    request(app).post("/api/auth/login").send({ email, password });

  it("limits login attempts per account, independently of other accounts", async () => {
    const app = testApp({
      rateLimits: { ...NO_RATE_LIMITS, loginPerEmail: { limit: 3, windowMs: 60_000 } },
    });
    for (let i = 0; i < 3; i++) expect((await login(app, "victim@x.test")).status).toBe(401);
    const blocked = await login(app, "VICTIM@x.test"); // same account, different casing
    expect(blocked.status).toBe(429);
    expect(blocked.headers["retry-after"]).toBeDefined();
    expect((await login(app, "someone-else@x.test")).status).toBe(401);
  });

  it("blocks even the correct password once an account is throttled", async () => {
    const app = testApp({
      rateLimits: { ...NO_RATE_LIMITS, loginPerEmail: { limit: 2, windowMs: 60_000 } },
    });
    await request(app).post("/api/auth/register").send({
      organizationName: "CoolBreeze AC",
      fullName: "Owner",
      email: "owner@x.test",
      password: PASSWORD,
    });
    await login(app, "owner@x.test");
    await login(app, "owner@x.test");
    expect((await login(app, "owner@x.test", PASSWORD)).status).toBe(429);
  });

  it("limits login attempts per IP across accounts", async () => {
    const app = testApp({
      rateLimits: { ...NO_RATE_LIMITS, loginPerIp: { limit: 2, windowMs: 60_000 } },
    });
    await login(app, "a@x.test");
    await login(app, "b@x.test");
    expect((await login(app, "c@x.test")).status).toBe(429);
  });

  it("ignores spoofed X-Forwarded-For unless a proxy is trusted", async () => {
    const app = testApp({
      rateLimits: { ...NO_RATE_LIMITS, loginPerIp: { limit: 1, windowMs: 60_000 } },
    });
    await login(app, "a@x.test").set("X-Forwarded-For", "203.0.113.1");
    const res = await login(app, "b@x.test").set("X-Forwarded-For", "203.0.113.2");
    expect(res.status).toBe(429);
  });

  it("limits registrations per IP", async () => {
    const app = testApp({
      rateLimits: { ...NO_RATE_LIMITS, registerPerIp: { limit: 1, windowMs: 60_000 } },
    });
    const body = (n: number) => ({
      organizationName: `Org ${n}`,
      fullName: "Owner",
      email: `o${n}@x.test`,
      password: PASSWORD,
    });
    expect((await request(app).post("/api/auth/register").send(body(1))).status).toBe(201);
    expect((await request(app).post("/api/auth/register").send(body(2))).status).toBe(429);
  });

  it("limits authenticated API calls per user", async () => {
    const app = testApp({
      rateLimits: { ...NO_RATE_LIMITS, apiPerUser: { limit: 2, windowMs: 60_000 } },
    });
    const reg = await request(app).post("/api/auth/register").send({
      organizationName: "CoolBreeze AC",
      fullName: "Owner",
      email: "owner@x.test",
      password: PASSWORD,
    });
    const auth = { Authorization: `Bearer ${reg.body.accessToken}` };
    expect((await request(app).get("/api/me").set(auth)).status).toBe(200);
    expect((await request(app).get("/api/me").set(auth)).status).toBe(200);
    expect((await request(app).get("/api/me").set(auth)).status).toBe(429);
  });
});

// Runs where a real Redis is available: CI provides one; locally set TEST_REDIS_URL
// (e.g. redis://localhost:6379 with docker compose up redis).
describe.skipIf(!process.env.TEST_REDIS_URL)("RedisRateLimiter (real Redis)", () => {
  let redis: Redis;
  beforeAll(async () => {
    redis = new Redis(process.env.TEST_REDIS_URL ?? "", { lazyConnect: true });
    await redis.connect();
  });
  afterAll(async () => {
    await redis.quit();
  });

  it("counts within a window, expires keys, and isolates keys", async () => {
    let now = Date.now();
    const limiter = new RedisRateLimiter(redis, () => now);
    const key = `test:${now}:${Math.random()}`;
    expect((await limiter.hit(key, 60_000)).count).toBe(1);
    expect((await limiter.hit(key, 60_000)).count).toBe(2);
    expect((await limiter.hit(`${key}:other`, 60_000)).count).toBe(1);

    const index = Math.floor(now / 60_000);
    const ttl = await redis.pttl(`rl:${key}:${index}`);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(60_000);

    now += 60_000;
    expect((await limiter.hit(key, 60_000)).count).toBe(1);
  });
});
