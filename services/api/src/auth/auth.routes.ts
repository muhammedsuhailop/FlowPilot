import type { AuthResponse } from "@flowpilot/shared-types";
import { Router, type CookieOptions, type Request, type Response } from "express";
import { z } from "zod";
import { ORGANIZATION_SLUG } from "../models/organization.model.js";
import type { UserManagementService } from "../users/user-management.service.js";
import type { AuthResult, AuthService } from "./auth.service.js";

export const REFRESH_COOKIE = "fp_rt";
/** The refresh cookie is only ever sent to the auth endpoints, never to the rest of the API. */
const REFRESH_COOKIE_PATH = "/api/auth";

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
// Upper bound keeps Argon2 work bounded for absurdly long inputs (hashing DoS).
const newPassword = z
  .string()
  .min(12, "Password must be at least 12 characters")
  .max(128, "Password must be at most 128 characters");

const registerSchema = z.strictObject({
  organizationName: z.string().trim().min(2).max(120),
  organizationSlug: z
    .string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(63)
    .regex(ORGANIZATION_SLUG, "Use lowercase letters, digits and single hyphens")
    .optional(),
  fullName: z.string().trim().min(1).max(120),
  email,
  password: newPassword,
});

const loginSchema = z.strictObject({
  email,
  // No length rules on login beyond the hashing bound: old passwords must still be accepted.
  password: z.string().min(1).max(128),
});

const invitePreviewSchema = z.strictObject({ token: z.string().max(128) });
const acceptInviteSchema = z.strictObject({
  token: z.string().max(128),
  password: newPassword,
  fullName: z.string().trim().min(1).max(120).optional(),
});

export interface AuthRouteOptions {
  cookieSecure: boolean;
  invites: UserManagementService;
}

export function authRouter(service: AuthService, options: AuthRouteOptions): Router {
  const router = Router();

  const cookieBase: CookieOptions = {
    httpOnly: true,
    secure: options.cookieSecure,
    // Strict: the browser never attaches it to cross-site requests, which blocks CSRF on refresh
    // and logout. Requires the web app and API to be served from the same site.
    sameSite: "strict",
    path: REFRESH_COOKIE_PATH,
  };

  const respond = (res: Response<AuthResponse>, result: AuthResult, status = 200) => {
    res.cookie(REFRESH_COOKIE, result.refreshToken, {
      ...cookieBase,
      expires: result.refreshExpiresAt,
    });
    res.setHeader("Cache-Control", "no-store");
    res.status(status).json(result.body);
  };

  const clearCookie = (res: Response) => res.clearCookie(REFRESH_COOKIE, cookieBase);

  const client = (req: Request) => ({
    userAgent: req.get("user-agent") ?? null,
    ip: req.ip ?? null,
  });

  router.post("/register", async (req, res) => {
    const input = registerSchema.parse(req.body);
    respond(res, await service.register(input, client(req)), 201);
  });

  router.post("/login", async (req, res) => {
    const { email: loginEmail, password } = loginSchema.parse(req.body);
    respond(res, await service.login(loginEmail, password, client(req)));
  });

  router.post("/refresh", async (req, res) => {
    try {
      respond(res, await service.refresh(req.cookies?.[REFRESH_COOKIE]));
    } catch (err) {
      clearCookie(res);
      throw err;
    }
  });

  // Invite links carry the token in the URL fragment; the web app posts it here in the body,
  // never in a URL, so it does not end up in logs.
  router.post("/invites/preview", async (req, res) => {
    const { token } = invitePreviewSchema.parse(req.body);
    res.setHeader("Cache-Control", "no-store");
    res.json(await options.invites.previewInvite(token));
  });

  router.post("/invites/accept", async (req, res) => {
    const input = acceptInviteSchema.parse(req.body);
    respond(
      res,
      await options.invites.acceptInvite(input.token, input.password, input.fullName, client(req)),
      201,
    );
  });

  router.post("/logout", async (req, res) => {
    await service.logout(req.cookies?.[REFRESH_COOKIE]);
    clearCookie(res);
    res.status(204).end();
  });

  return router;
}
