import { USER_ROLES, can, type Permission, type UserRole } from "@flowpilot/shared-types";
import type { Request, RequestHandler } from "express";
import { errors as joseErrors } from "jose";
import { Types } from "mongoose";
import { verifyAccessToken, type TokenKeys } from "../auth/tokens.js";
import { toTenantId, type TenantId } from "../db/tenancy.js";
import { isSessionActive } from "../repositories/session.repository.js";
import { AppError } from "./errors.js";

/** Who is calling. The only trusted source of tenantId for every handler after authenticate(). */
export interface AuthContext {
  userId: Types.ObjectId;
  tenantId: TenantId;
  role: UserRole;
  sessionId: Types.ObjectId;
}

declare module "express-serve-static-core" {
  interface Request {
    auth?: AuthContext;
  }
}

const BEARER = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/;
const OBJECT_ID = /^[0-9a-f]{24}$/;

const unauthenticated = () =>
  new AppError(401, "UNAUTHENTICATED", "Missing or invalid access token");

/**
 * Verifies the Bearer access token (signature, HS256, issuer, audience, expiry), then checks that
 * its session is still live, so logout and token-reuse revocation take effect immediately rather
 * than when the access token expires.
 */
export function authenticate(keys: TokenKeys): RequestHandler {
  return async (req, _res, next) => {
    const token = BEARER.exec(req.get("authorization") ?? "")?.[1];
    if (!token) throw unauthenticated();

    let claims;
    try {
      claims = await verifyAccessToken(token, keys);
    } catch (err) {
      if (err instanceof joseErrors.JWTExpired) {
        throw new AppError(401, "TOKEN_EXPIRED", "Access token expired, refresh it");
      }
      throw unauthenticated();
    }
    const { userId, tenantId, sessionId, role } = claims;
    if (
      ![userId, tenantId, sessionId].every((id) => OBJECT_ID.test(id)) ||
      !USER_ROLES.includes(role)
    ) {
      throw unauthenticated();
    }

    const auth: AuthContext = {
      userId: new Types.ObjectId(userId),
      tenantId: toTenantId(new Types.ObjectId(tenantId)),
      role,
      sessionId: new Types.ObjectId(sessionId),
    };
    if (!(await isSessionActive(auth.tenantId, auth.sessionId, auth.userId))) {
      throw new AppError(401, "SESSION_REVOKED", "Session ended, please sign in again");
    }
    req.auth = auth;
    next();
  };
}

/** The verified caller. Throws if used on a route without authenticate() in front of it. */
export function requireAuth(req: Request): AuthContext {
  if (!req.auth) throw new Error("requireAuth() called on a route without authenticate()");
  return req.auth;
}

/** 403 unless the caller's role grants `permission` (matrix in @flowpilot/shared-types). */
export function requirePermission(permission: Permission): RequestHandler {
  return (req, _res, next) => {
    const auth = req.auth;
    if (!auth) throw unauthenticated();
    if (!can(auth.role, permission)) {
      throw new AppError(403, "FORBIDDEN", "You do not have permission to do this");
    }
    next();
  };
}
