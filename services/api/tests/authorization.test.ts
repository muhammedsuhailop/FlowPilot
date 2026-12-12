import type { Permission, UserRole } from "@flowpilot/shared-types";
import express from "express";
import { SignJWT } from "jose";
import { Types } from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { hashPassword } from "../src/auth/password.js";
import { REFRESH_COOKIE } from "../src/auth/auth.routes.js";
import { toTenantId } from "../src/db/tenancy.js";
import { authenticate, requireAuth, requirePermission } from "../src/http/authenticate.js";
import { errorHandler } from "../src/http/errors.js";
import { OrganizationModel } from "../src/models/organization.model.js";
import { SessionModel } from "../src/models/session.model.js";
import { UserModel } from "../src/models/user.model.js";
import { createUser } from "../src/repositories/user.repository.js";
import { SKIP_TENANT_SCOPE } from "../src/db/tenancy.js";
import { TEST_AUTH, testApp } from "./helpers/app.js";
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from "./helpers/mongo.js";

const app = testApp();
const PASSWORD = "correct horse battery staple";
const encoder = new TextEncoder();

interface Account {
  accessToken: string;
  refreshToken: string;
  userId: string;
  tenantId: string;
}

async function registerOwner(org: string, email: string): Promise<Account> {
  const res = await request(app)
    .post("/api/auth/register")
    .send({ organizationName: org, fullName: "Owner", email, password: PASSWORD });
  expect(res.status).toBe(201);
  const cookie = ([] as string[])
    .concat(res.headers["set-cookie"] ?? [])
    .find((c) => c.startsWith(`${REFRESH_COOKIE}=`));
  return {
    accessToken: res.body.accessToken,
    refreshToken: cookie?.split(";")[0]?.slice(REFRESH_COOKIE.length + 1) ?? "",
    userId: res.body.user.id,
    tenantId: res.body.organization.id,
  };
}

async function addMember(tenantId: string, role: UserRole, email: string): Promise<string> {
  await createUser(toTenantId(new Types.ObjectId(tenantId)), {
    email,
    fullName: role,
    role,
    passwordHash: await hashPassword(PASSWORD),
  });
  const res = await request(app).post("/api/auth/login").send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  return res.body.accessToken as string;
}

const me = (token?: string) => {
  const req = request(app).get("/api/me");
  return token ? req.set("Authorization", `Bearer ${token}`) : req;
};

/** Sign a token exactly like the API does, but with chosen claims/keys/expiry. */
function forge(
  claims: Record<string, unknown>,
  opts: { secret?: string; exp?: string | number; iss?: string; aud?: string } = {},
) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(opts.iss ?? "flowpilot-api")
    .setAudience(opts.aud ?? "flowpilot-web")
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? "15m")
    .sign(encoder.encode(opts.secret ?? TEST_AUTH.accessSecret));
}

describe("authentication & authorization", () => {
  beforeAll(async () => {
    await startTestDatabase();
    await Promise.all([OrganizationModel.init(), UserModel.init(), SessionModel.init()]);
  });
  afterAll(stopTestDatabase);
  beforeEach(clearTestDatabase);

  describe("GET /api/me", () => {
    it("returns the caller's own user and organization", async () => {
      const a = await registerOwner("CoolBreeze AC", "a@coolbreeze.test");
      const res = await me(a.accessToken);
      expect(res.status).toBe(200);
      expect(res.headers["cache-control"]).toBe("no-store");
      expect(res.body.user).toMatchObject({ id: a.userId, role: "BUSINESS_OWNER" });
      expect(res.body.organization).toMatchObject({ id: a.tenantId, currency: "AED" });
    });

    it("scopes every caller to their own tenant", async () => {
      const a = await registerOwner("CoolBreeze AC", "a@coolbreeze.test");
      const b = await registerOwner("Desert Frost", "b@desertfrost.test");
      expect((await me(a.accessToken)).body.organization.id).toBe(a.tenantId);
      expect((await me(b.accessToken)).body.organization.id).toBe(b.tenantId);
    });
  });

  describe("access token checks", () => {
    let a: Account;
    let claims: Record<string, unknown>;
    beforeEach(async () => {
      a = await registerOwner("CoolBreeze AC", "a@coolbreeze.test");
      const [session] = await SessionModel.find({}).setOptions(SKIP_TENANT_SCOPE).exec();
      claims = {
        sub: a.userId,
        tid: a.tenantId,
        role: "BUSINESS_OWNER",
        sid: String(session?._id),
      };
    });

    it("accepts a correctly signed token (control for the cases below)", async () => {
      expect((await me(await forge({ ...claims }))).status).toBe(200);
    });

    it.each([
      ["no Authorization header", () => undefined],
      ["a non-Bearer scheme", () => "Basic abc"],
      ["a malformed token", () => "Bearer not.a.jwt!"],
    ])("rejects %s", async (_name, header) => {
      const h = header();
      const req = request(app).get("/api/me");
      const res = await (h ? req.set("Authorization", h) : req);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHENTICATED");
    });

    it("rejects a token signed with another key (e.g. the refresh secret)", async () => {
      const res = await me(await forge(claims, { secret: TEST_AUTH.refreshSecret }));
      expect(res.status).toBe(401);
    });

    it("rejects a tampered payload", async () => {
      const [h, , s] = a.accessToken.split(".");
      const payload = Buffer.from(
        JSON.stringify({
          ...claims,
          role: "BUSINESS_OWNER",
          tid: new Types.ObjectId().toHexString(),
        }),
      ).toString("base64url");
      expect((await me(`${h}.${payload}.${s}`)).status).toBe(401);
    });

    it('rejects an unsigned alg "none" token', async () => {
      const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
      const body = Buffer.from(
        JSON.stringify({ ...claims, iss: "flowpilot-api", aud: "flowpilot-web", exp: 9e9 }),
      ).toString("base64url");
      const res = await request(app)
        .get("/api/me")
        .set("Authorization", `Bearer ${header}.${body}.`);
      expect(res.status).toBe(401);
    });

    it("rejects a wrong issuer or audience", async () => {
      expect((await me(await forge(claims, { iss: "evil" }))).status).toBe(401);
      expect((await me(await forge(claims, { aud: "other-app" }))).status).toBe(401);
    });

    it("reports an expired token distinctly so the client knows to refresh", async () => {
      const res = await me(await forge(claims, { exp: Math.floor(Date.now() / 1000) - 10 }));
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("TOKEN_EXPIRED");
    });

    it("rejects tokens with malformed ids or an unknown role", async () => {
      expect((await me(await forge({ ...claims, tid: "not-an-id" }))).status).toBe(401);
      expect((await me(await forge({ ...claims, role: "PLATFORM_ADMIN" }))).status).toBe(401);
    });

    it("rejects a validly signed token whose session belongs to another tenant", async () => {
      const b = await registerOwner("Desert Frost", "b@desertfrost.test");
      const res = await me(await forge({ ...claims, tid: b.tenantId }));
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("SESSION_REVOKED");
    });

    it("stops accepting the access token immediately after logout", async () => {
      expect((await me(a.accessToken)).status).toBe(200);
      await request(app)
        .post("/api/auth/logout")
        .set("Cookie", `${REFRESH_COOKIE}=${a.refreshToken}`);
      const res = await me(a.accessToken);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("SESSION_REVOKED");
    });

    it("rejects a disabled user even while the session is live", async () => {
      await UserModel.updateOne({ email: "a@coolbreeze.test" }, { status: "DISABLED" })
        .setOptions(SKIP_TENANT_SCOPE)
        .exec();
      expect((await me(a.accessToken)).status).toBe(401);
    });
  });

  describe("requirePermission", () => {
    // A throwaway app exercising the real middleware for a few representative permissions.
    const probe = express();
    probe.use(authenticate(TEST_AUTH));
    const guarded: Permission[] = [
      "ORG_SETTINGS_MANAGE",
      "USERS_MANAGE",
      "KNOWLEDGE_BASE_MANAGE",
      "SERVICE_REQUESTS_APPROVE",
      "CUSTOMERS_VIEW",
    ];
    for (const p of guarded) {
      probe.post(`/probe/${p}`, requirePermission(p), (req, res) => {
        res.json({ tenantId: String(requireAuth(req).tenantId) });
      });
    }
    probe.use(errorHandler);

    // [Owner, Admin, Agent, Viewer]: expected HTTP status per permission.
    const expected: Record<string, [number, number, number, number]> = {
      ORG_SETTINGS_MANAGE: [200, 403, 403, 403],
      USERS_MANAGE: [200, 200, 403, 403],
      KNOWLEDGE_BASE_MANAGE: [200, 200, 403, 403], // US-1.2: Support Agent gets 403 on KB
      SERVICE_REQUESTS_APPROVE: [200, 200, 200, 403],
      CUSTOMERS_VIEW: [200, 200, 200, 200],
    };

    it("enforces the matrix for every role through real tokens", async () => {
      const owner = await registerOwner("CoolBreeze AC", "owner@coolbreeze.test");
      const tokens: string[] = [
        owner.accessToken,
        await addMember(owner.tenantId, "BUSINESS_ADMIN", "admin@coolbreeze.test"),
        await addMember(owner.tenantId, "SUPPORT_AGENT", "agent@coolbreeze.test"),
        await addMember(owner.tenantId, "VIEWER", "viewer@coolbreeze.test"),
      ];
      for (const [permission, statuses] of Object.entries(expected)) {
        const actual = [];
        for (const token of tokens) {
          const res = await request(probe)
            .post(`/probe/${permission}`)
            .set("Authorization", `Bearer ${token}`);
          actual.push(res.status);
          if (res.status === 403) expect(res.body.error.code).toBe("FORBIDDEN");
          if (res.status === 200) expect(res.body.tenantId).toBe(owner.tenantId);
        }
        expect({ permission, actual }).toEqual({ permission, actual: statuses });
      }
    });

    it("answers 401, not 403, when there is no valid token", async () => {
      expect((await request(probe).post("/probe/CUSTOMERS_VIEW")).status).toBe(401);
    });
  });
});
