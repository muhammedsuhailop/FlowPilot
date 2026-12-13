import { z } from "zod";

const PLACEHOLDER_SECRET = /change-me/i;

// HMAC/JWT keys: 32+ chars (256 bits of ASCII) so HS256 keys are not brute-forceable.
const secret = (fallback: string) => z.string().min(32).default(fallback);

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    API_PORT: z.coerce.number().int().positive().default(4000),
    CORS_ORIGIN: z.string().default("http://localhost:5173"),
    MONGO_URI: z.string().min(1).default("mongodb://localhost:27017/flowpilot"),
    REDIS_URL: z.string().min(1).default("redis://localhost:6379"),
    S3_ENDPOINT: z.url().default("http://localhost:9000"),
    S3_REGION: z.string().min(1).default("us-east-1"),
    S3_BUCKET: z.string().min(1).default("flowpilot-docs"),
    S3_ACCESS_KEY: z.string().min(1).default("flowpilot-dev-key"),
    S3_SECRET_KEY: z.string().min(1).default("flowpilot-dev-secret-change-me"),
    AI_SERVICE_URL: z.url().default("http://localhost:8000"),
    JWT_ACCESS_SECRET: secret("change-me-access-secret-min-32-chars"),
    /** HMAC key for hashing opaque refresh tokens at rest. */
    JWT_REFRESH_SECRET: secret("change-me-refresh-secret-min-32-chars"),
    INTERNAL_SERVICE_TOKEN: secret("change-me-internal-hmac-secret-min-32-chars"),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    /** Sliding lifetime: each refresh extends the session by this much. */
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    /** Absolute cap from login, regardless of refreshes. */
    SESSION_MAX_AGE_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    /** Defaults to true in production. Browsers only send Secure cookies over HTTPS. */
    /** Web app origin; invite links point here. */
    APP_BASE_URL: z.url().default("http://localhost:5173"),
    INVITE_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(72),
    /** Number of reverse proxies in front of the API whose X-Forwarded-For is trusted. */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
    COOKIE_SECURE: z
      .enum(["true", "false"])
      .optional()
      .transform((v) => (v === undefined ? undefined : v === "true")),
  })
  .transform((env) => ({
    ...env,
    COOKIE_SECURE: env.COOKIE_SECURE ?? env.NODE_ENV === "production",
  }))
  .superRefine((env, ctx) => {
    if (env.REFRESH_TOKEN_TTL_DAYS > env.SESSION_MAX_AGE_DAYS) {
      ctx.addIssue({
        code: "custom",
        path: ["REFRESH_TOKEN_TTL_DAYS"],
        message: "must not exceed SESSION_MAX_AGE_DAYS",
      });
    }
    if (env.NODE_ENV !== "production") return;
    for (const key of [
      "JWT_ACCESS_SECRET",
      "JWT_REFRESH_SECRET",
      "INTERNAL_SERVICE_TOKEN",
    ] as const) {
      if (PLACEHOLDER_SECRET.test(env[key])) {
        ctx.addIssue({ code: "custom", path: [key], message: "placeholder secret in production" });
      }
    }
    if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: "custom",
        path: ["JWT_REFRESH_SECRET"],
        message: "must differ from JWT_ACCESS_SECRET",
      });
    }
  });

export type ApiEnv = z.infer<typeof envSchema>;

export function loadEnv(source: Record<string, string | undefined> = process.env): ApiEnv {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid API environment configuration: ${issues}`);
  }
  return parsed.data;
}
