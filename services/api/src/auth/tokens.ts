import { createHmac, randomBytes } from "node:crypto";
import type { UserRole } from "@flowpilot/shared-types";
import { SignJWT, jwtVerify } from "jose";
import { isValidObjectId } from "mongoose";

const ISSUER = "flowpilot-api";
const AUDIENCE = "flowpilot-web";
const ALGORITHM = "HS256";

export interface AccessTokenClaims {
  userId: string;
  tenantId: string;
  role: UserRole;
  sessionId: string;
}

export interface TokenKeys {
  accessSecret: string;
  refreshSecret: string;
  accessTokenTtlSeconds: number;
}

const encoder = new TextEncoder();

export function signAccessToken(claims: AccessTokenClaims, keys: TokenKeys): Promise<string> {
  return new SignJWT({ tid: claims.tenantId, role: claims.role, sid: claims.sessionId })
    .setProtectedHeader({ alg: ALGORITHM, typ: "JWT" })
    .setSubject(claims.userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${keys.accessTokenTtlSeconds}s`)
    .sign(encoder.encode(keys.accessSecret));
}

/** Verifies signature, algorithm (pinned to HS256), issuer, audience and expiry. Throws if invalid. */
export async function verifyAccessToken(
  token: string,
  keys: TokenKeys,
): Promise<AccessTokenClaims> {
  const { payload } = await jwtVerify(token, encoder.encode(keys.accessSecret), {
    algorithms: [ALGORITHM],
    issuer: ISSUER,
    audience: AUDIENCE,
  });
  const { sub, tid, role, sid } = payload as Record<string, unknown>;
  if (typeof sub !== "string" || typeof tid !== "string" || typeof sid !== "string") {
    throw new Error("access token is missing required claims");
  }
  return { userId: sub, tenantId: tid, role: role as UserRole, sessionId: sid };
}

// ---------- Refresh tokens: opaque "<sessionId>.<256-bit secret>", stored only as an HMAC ----------

export interface ParsedRefreshToken {
  sessionId: string;
  secret: string;
}

const SECRET_PATTERN = /^[A-Za-z0-9_-]{43}$/; // 32 random bytes, base64url without padding

export function generateRefreshSecret(): string {
  return randomBytes(32).toString("base64url");
}

export function formatRefreshToken(sessionId: string, secret: string): string {
  return `${sessionId}.${secret}`;
}

export function parseRefreshToken(token: unknown): ParsedRefreshToken | null {
  if (typeof token !== "string" || token.length > 128) return null;
  const [sessionId, secret, ...rest] = token.split(".");
  if (rest.length > 0 || !sessionId || !secret) return null;
  if (!isValidObjectId(sessionId) || sessionId.length !== 24 || !SECRET_PATTERN.test(secret)) {
    return null;
  }
  return { sessionId, secret };
}

/** Keyed hash so a database leak alone cannot be used to check guessed tokens. */
export function hashRefreshSecret(secret: string, refreshKey: string): string {
  return createHmac("sha256", refreshKey).update(secret).digest("base64url");
}

// ---------- Invite tokens: same opaque "<inviteId>.<secret>" shape, separate hash domain ----------

export const generateInviteSecret = generateRefreshSecret;
export const formatInviteToken = formatRefreshToken;
export const parseInviteToken = parseRefreshToken;

/** Domain-separated from refresh hashes, so one kind of secret can never satisfy the other. */
export function hashInviteSecret(secret: string, key: string): string {
  return createHmac("sha256", key).update(`invite:${secret}`).digest("base64url");
}
