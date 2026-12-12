import { createHash } from "node:crypto";
import type { Request, RequestHandler } from "express";
import type { Redis } from "ioredis";
import { AppError } from "./errors.js";

export interface RateLimitResult {
  count: number;
  /** Milliseconds until the current window resets. */
  resetMs: number;
}

/** Fixed-window counter: `hit` counts one request against `key` and returns the window's total. */
export interface RateLimiter {
  hit(key: string, windowMs: number): Promise<RateLimitResult>;
}

function windowOf(now: number, windowMs: number) {
  const index = Math.floor(now / windowMs);
  return { index, resetMs: (index + 1) * windowMs - now };
}

/** Shared across API instances. Keys follow database-design.md §4: `rl:{scope}:{id}:{window}`. */
export class RedisRateLimiter implements RateLimiter {
  constructor(
    private readonly redis: Redis,
    private readonly now: () => number = Date.now,
  ) {}

  async hit(key: string, windowMs: number): Promise<RateLimitResult> {
    const { index, resetMs } = windowOf(this.now(), windowMs);
    const redisKey = `rl:${key}:${index}`;
    // NX: set the expiry once per window; it only cleans up, the window index in the key does
    // the actual windowing.
    const results = await this.redis
      .multi()
      .incr(redisKey)
      .pexpire(redisKey, windowMs, "NX")
      .exec();
    const [incrError, count] = results?.[0] ?? [new Error("empty MULTI result"), 0];
    if (incrError) throw incrError;
    return { count: Number(count), resetMs };
  }
}

/** Single-process limiter for tests and Redis-less tooling. Not shared between instances. */
export class MemoryRateLimiter implements RateLimiter {
  private readonly counters = new Map<string, { index: number; count: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  async hit(key: string, windowMs: number): Promise<RateLimitResult> {
    const { index, resetMs } = windowOf(this.now(), windowMs);
    const mapKey = `${key}:${windowMs}`;
    const current = this.counters.get(mapKey);
    const count = current && current.index === index ? current.count + 1 : 1;
    this.counters.set(mapKey, { index, count });
    if (this.counters.size > 10_000) this.prune(index);
    return { count, resetMs };
  }

  private prune(currentIndex: number) {
    for (const [k, v] of this.counters) if (v.index < currentIndex) this.counters.delete(k);
  }
}

export interface RateLimitRule {
  /** Scope in the counter key, e.g. "login:ip". */
  name: string;
  limit: number;
  windowMs: number;
  /** Identity to count against, or null to skip this rule for the request. */
  key: (req: Request) => string | null;
}

/** Hash identifiers such as emails so personal data never appears in Redis keys. */
export function hashKey(value: string): string {
  return createHash("sha256").update(value).digest("base64url").slice(0, 32);
}

export const byIp = (req: Request) => req.ip ?? "unknown";

export const byBodyEmail = (req: Request) => {
  const email: unknown = (req.body as Record<string, unknown> | undefined)?.email;
  return typeof email === "string" && email.trim() ? hashKey(email.trim().toLowerCase()) : null;
};

/**
 * Applies every rule; the request is rejected with 429 if any rule is over its limit. If the
 * limiter itself fails (e.g. Redis down) the request is allowed and the error logged: rate limiting
 * must not take the API down, and readiness reports Redis as unavailable.
 */
export function rateLimit(limiter: RateLimiter, rules: RateLimitRule[]): RequestHandler {
  return async (req, res, next) => {
    let retryAfterMs = 0;
    for (const rule of rules) {
      const id = rule.key(req);
      if (id === null) continue;
      try {
        const { count, resetMs } = await limiter.hit(`${rule.name}:${id}`, rule.windowMs);
        if (count > rule.limit) retryAfterMs = Math.max(retryAfterMs, resetMs);
      } catch (err) {
        // One line per failure: during a Redis outage this fires on every request.
        const reason = err instanceof Error ? err.message : String(err);
        console.error(
          `[flowpilot-api] rate limiter unavailable (${rule.name}), allowing: ${reason}`,
        );
      }
    }
    if (retryAfterMs > 0) {
      res.setHeader("Retry-After", String(Math.ceil(retryAfterMs / 1000)));
      throw new AppError(429, "RATE_LIMITED", "Too many requests, please try again later");
    }
    next();
  };
}
