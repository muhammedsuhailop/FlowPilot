import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  MONGO_URI: z.string().min(1).default("mongodb://localhost:27017/flowpilot"),
  REDIS_URL: z.string().min(1).default("redis://localhost:6379"),
  S3_ENDPOINT: z.string().url().default("http://localhost:9000"),
  S3_REGION: z.string().min(1).default("us-east-1"),
  S3_BUCKET: z.string().min(1).default("flowpilot-docs"),
  S3_ACCESS_KEY: z.string().min(1).default("flowpilot-dev-key"),
  S3_SECRET_KEY: z.string().min(1).default("flowpilot-dev-secret-change-me"),
  AI_SERVICE_URL: z.string().url().default("http://localhost:8000"),
  JWT_ACCESS_SECRET: z.string().min(16).default("change-me-access-secret-min-32-chars"),
  JWT_REFRESH_SECRET: z.string().min(16).default("change-me-refresh-secret-min-32-chars"),
  INTERNAL_SERVICE_TOKEN: z.string().min(16).default("change-me-internal-hmac-secret-min-32-chars"),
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
