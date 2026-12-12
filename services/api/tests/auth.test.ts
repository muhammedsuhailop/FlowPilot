import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { REFRESH_COOKIE } from "../src/auth/auth.routes.js";
import { slugify } from "../src/auth/auth.service.js";
import { verifyAccessToken } from "../src/auth/tokens.js";
import { SKIP_TENANT_SCOPE } from "../src/db/tenancy.js";
import { OrganizationModel } from "../src/models/organization.model.js";
import { SessionModel } from "../src/models/session.model.js";
import { UserModel } from "../src/models/user.model.js";
import { TEST_AUTH, testApp } from "./helpers/app.js";
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from "./helpers/mongo.js";

const app = testApp();
const PASSWORD = "correct horse battery staple";

const owner = {
  organizationName: "CoolBreeze AC Services",
  fullName: "Aisha Owner",
  email: "aisha@coolbreeze.test",
  password: PASSWORD,
};

function setCookies(res: request.Response): string[] {
  const raw = res.headers["set-cookie"] as unknown;
  return Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : [];
}

/** The refresh cookie's value, or "" if the response cleared it. */
function refreshCookie(res: request.Response): string | undefined {
  const cookie = setCookies(res).find((c) => c.startsWith(`${REFRESH_COOKIE}=`));
  return cookie?.split(";")[0]?.slice(REFRESH_COOKIE.length + 1);
}

const withCookie = (token: string) => `${REFRESH_COOKIE}=${token}`;

async function register(body: Record<string, unknown> = owner) {
  return request(app).post("/api/auth/register").send(body);
}

function refresh(token?: string) {
  const req = request(app).post("/api/auth/refresh");
  return token === undefined ? req : req.set("Cookie", withCookie(token));
}

const allSessions = () => SessionModel.find({}).setOptions(SKIP_TENANT_SCOPE).exec();

describe("auth API", () => {
  beforeAll(async () => {
    await startTestDatabase();
    await Promise.all([OrganizationModel.init(), UserModel.init(), SessionModel.init()]);
  });
  afterAll(stopTestDatabase);
  beforeEach(clearTestDatabase);

  describe("POST /api/auth/register", () => {
    it("creates the organization, its owner and a session", async () => {
      const res = await register();
      expect(res.status).toBe(201);
      expect(res.headers["cache-control"]).toBe("no-store");
      expect(res.body.tokenType).toBe("Bearer");
      expect(res.body.expiresIn).toBe(900);
      expect(res.body.user).toMatchObject({
        email: "aisha@coolbreeze.test",
        fullName: "Aisha Owner",
        role: "BUSINESS_OWNER",
        status: "ACTIVE",
      });
      expect(res.body.organization).toMatchObject({
        name: "CoolBreeze AC Services",
        slug: "coolbreeze-ac-services",
        currency: "AED",
        timezone: "Asia/Dubai",
      });
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|argon2/);

      const claims = await verifyAccessToken(res.body.accessToken, TEST_AUTH);
      expect(claims).toMatchObject({
        userId: res.body.user.id,
        tenantId: res.body.organization.id,
        role: "BUSINESS_OWNER",
      });
      const sessions = await allSessions();
      expect(sessions).toHaveLength(1);
      expect(String(sessions[0]?._id)).toBe(claims.sessionId);
    });

    it("sets a hardened refresh cookie scoped to /api/auth", async () => {
      const cookie = setCookies(await register()).find((c) => c.startsWith(`${REFRESH_COOKIE}=`));
      expect(cookie).toBeDefined();
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Strict/i);
      expect(cookie).toMatch(/Path=\/api\/auth(;|$)/);
      expect(cookie).toMatch(/Expires=/);
    });

    it("stores the password only as an Argon2id hash, and the refresh token only as an HMAC", async () => {
      const res = await register();
      const user = await UserModel.findOne({ email: owner.email })
        .select("+passwordHash")
        .setOptions(SKIP_TENANT_SCOPE)
        .exec();
      expect(user?.passwordHash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
      const token = refreshCookie(res) ?? "";
      const [session] = await allSessions();
      expect(session?.tokenHash).toBeDefined();
      expect(token).not.toContain(session?.tokenHash ?? "missing");
    });

    it("rejects a duplicate email (case-insensitive) without leaving an orphan organization", async () => {
      await register();
      const res = await register({
        ...owner,
        organizationName: "Copycat Cooling",
        email: "AISHA@CoolBreeze.test",
      });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("EMAIL_TAKEN");
      expect(await OrganizationModel.countDocuments()).toBe(1);
    });

    it("rejects a requested slug that is taken, but suffixes a derived one", async () => {
      await register({ ...owner, organizationSlug: "coolbreeze" });
      const taken = await register({
        ...owner,
        email: "b@b.test",
        organizationSlug: "coolbreeze",
      });
      expect(taken.status).toBe(409);
      expect(taken.body.error.code).toBe("SLUG_TAKEN");

      await register({ ...owner, email: "c@c.test", organizationName: "Desert Frost" });
      const derived = await register({
        ...owner,
        email: "d@d.test",
        organizationName: "Desert Frost",
      });
      expect(derived.status).toBe(201);
      expect(derived.body.organization.slug).toMatch(/^desert-frost-[0-9a-f]{6}$/);
    });

    it("validates input without echoing submitted values", async () => {
      const res = await register({ ...owner, password: "short-pw", email: "nope" });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      const paths = (res.body.error.details as Array<{ path: string }>).map((d) => d.path);
      expect(paths).toEqual(expect.arrayContaining(["email", "password"]));
      expect(JSON.stringify(res.body)).not.toContain("short-pw");
    });

    it("rejects a tenantId or role smuggled into the body (US-1.3)", async () => {
      for (const extra of [{ tenantId: "6650c2f1a3b4c5d6e7f80911" }, { role: "BUSINESS_ADMIN" }]) {
        const res = await register({ ...owner, ...extra });
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe("VALIDATION_ERROR");
      }
      expect(await OrganizationModel.countDocuments()).toBe(0);
    });

    it("answers malformed JSON with 400, not 500", async () => {
      const res = await request(app)
        .post("/api/auth/register")
        .set("Content-Type", "application/json")
        .send('{"email": ');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("INVALID_JSON");
    });
  });

  describe("POST /api/auth/login", () => {
    beforeEach(async () => {
      await register();
    });

    it("signs in with a case-insensitive email and opens a second session", async () => {
      const res = await request(app)
        .post("/api/auth/login")
        .send({ email: "  Aisha@CoolBreeze.TEST ", password: PASSWORD });
      expect(res.status).toBe(200);
      expect(res.body.user.role).toBe("BUSINESS_OWNER");
      expect(refreshCookie(res)).toBeTruthy();
      expect(await allSessions()).toHaveLength(2);
    });

    it("gives the same answer for a wrong password and an unknown email", async () => {
      const wrong = await request(app)
        .post("/api/auth/login")
        .send({ email: owner.email, password: "wrong password here" });
      const unknown = await request(app)
        .post("/api/auth/login")
        .send({ email: "ghost@nowhere.test", password: PASSWORD });
      expect(wrong.status).toBe(401);
      expect(unknown.status).toBe(401);
      expect(wrong.body).toEqual(unknown.body);
      expect(wrong.body.error.code).toBe("INVALID_CREDENTIALS");
      expect(refreshCookie(wrong)).toBeUndefined();
    });

    it("refuses disabled accounts and suspended organizations", async () => {
      await UserModel.updateOne({ email: owner.email }, { status: "DISABLED" })
        .setOptions(SKIP_TENANT_SCOPE)
        .exec();
      const disabled = await request(app)
        .post("/api/auth/login")
        .send({ email: owner.email, password: PASSWORD });
      expect(disabled.status).toBe(403);
      expect(disabled.body.error.code).toBe("ACCOUNT_DISABLED");

      await UserModel.updateOne({ email: owner.email }, { status: "ACTIVE" })
        .setOptions(SKIP_TENANT_SCOPE)
        .exec();
      await OrganizationModel.updateOne({}, { status: "SUSPENDED" }).exec();
      const suspended = await request(app)
        .post("/api/auth/login")
        .send({ email: owner.email, password: PASSWORD });
      expect(suspended.status).toBe(403);
      expect(suspended.body.error.code).toBe("ORGANIZATION_SUSPENDED");
    });
  });

  describe("POST /api/auth/refresh", () => {
    it("rotates the refresh token and issues a new access token", async () => {
      const first = refreshCookie(await register()) ?? "";
      const res = await refresh(first);
      expect(res.status).toBe(200);
      const second = refreshCookie(res) ?? "";
      expect(second).toBeTruthy();
      expect(second).not.toBe(first);
      expect(second.split(".")[0]).toBe(first.split(".")[0]); // same session, new secret
      await verifyAccessToken(res.body.accessToken, TEST_AUTH);
      expect((await refresh(second)).status).toBe(200);
    });

    it("rejects a missing or malformed cookie and clears it", async () => {
      expect((await refresh()).status).toBe(401);
      const garbage = await refresh("not-a-token");
      expect(garbage.status).toBe(401);
      expect(garbage.body.error.code).toBe("INVALID_REFRESH_TOKEN");
      expect(refreshCookie(garbage)).toBe("");
    });

    it("revokes the whole session when a rotated-away token is replayed", async () => {
      const stolen = refreshCookie(await register()) ?? "";
      const current = refreshCookie(await refresh(stolen)) ?? "";

      const replay = await refresh(stolen);
      expect(replay.status).toBe(401);
      expect(replay.body.error.code).toBe("REFRESH_TOKEN_REUSED");

      // The legitimate holder is logged out too: nobody keeps a possibly-compromised session.
      expect((await refresh(current)).status).toBe(401);
      const [session] = await allSessions();
      expect(session?.revokedReason).toBe("REUSE_DETECTED");
    });

    it("does not let a forged secret for a known session id revoke that session", async () => {
      const real = refreshCookie(await register()) ?? "";
      const [sessionId] = real.split(".");
      const forged = `${sessionId}.${"A".repeat(43)}`;
      const res = await refresh(forged);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("INVALID_REFRESH_TOKEN");
      expect((await refresh(real)).status).toBe(200);
    });

    it("lets only one of two concurrent refreshes with the same token succeed", async () => {
      const token = refreshCookie(await register()) ?? "";
      const results = await Promise.all([refresh(token), refresh(token)]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
      // The loser looks exactly like a replay, so the session is revoked: the web client must
      // serialize refreshes (single-flight) to avoid logging itself out.
      const [session] = await allSessions();
      expect(session?.revokedReason).toBe("REUSE_DETECTED");
    });

    it("picks up role changes and refuses users disabled after login", async () => {
      const token = refreshCookie(await register()) ?? "";
      await UserModel.updateOne({ email: owner.email }, { role: "VIEWER" })
        .setOptions(SKIP_TENANT_SCOPE)
        .exec();
      const res = await refresh(token);
      expect(res.status).toBe(200);
      expect((await verifyAccessToken(res.body.accessToken, TEST_AUTH)).role).toBe("VIEWER");

      await UserModel.updateOne({ email: owner.email }, { status: "DISABLED" })
        .setOptions(SKIP_TENANT_SCOPE)
        .exec();
      expect((await refresh(refreshCookie(res) ?? "")).status).toBe(401);
      const [session] = await allSessions();
      expect(session?.revokedReason).toBe("USER_INACTIVE");
    });

    it("rejects an expired session", async () => {
      const token = refreshCookie(await register()) ?? "";
      await SessionModel.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } })
        .setOptions(SKIP_TENANT_SCOPE)
        .exec();
      expect((await refresh(token)).status).toBe(401);
    });

    it("never extends a session past its absolute expiry", async () => {
      const token = refreshCookie(await register()) ?? "";
      const cap = new Date(Date.now() + 60 * 60 * 1000);
      await SessionModel.collection.updateMany({}, { $set: { absoluteExpiresAt: cap } });
      expect((await refresh(token)).status).toBe(200);
      const [session] = await allSessions();
      expect(session?.expiresAt.getTime()).toBe(cap.getTime());
    });
  });

  describe("POST /api/auth/logout", () => {
    it("revokes the session, clears the cookie and is idempotent", async () => {
      const token = refreshCookie(await register()) ?? "";
      const res = await request(app).post("/api/auth/logout").set("Cookie", withCookie(token));
      expect(res.status).toBe(204);
      expect(refreshCookie(res)).toBe("");
      expect((await refresh(token)).status).toBe(401);
      const [session] = await allSessions();
      expect(session?.revokedReason).toBe("LOGOUT");

      expect((await request(app).post("/api/auth/logout")).status).toBe(204);
    });

    it("cannot be used to revoke someone else's session with a guessed secret", async () => {
      const real = refreshCookie(await register()) ?? "";
      const forged = `${real.split(".")[0]}.${"B".repeat(43)}`;
      await request(app).post("/api/auth/logout").set("Cookie", withCookie(forged));
      expect((await refresh(real)).status).toBe(200);
    });
  });

  it("answers unknown routes with a JSON 404", async () => {
    const res = await request(app).get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it.each([
    ["CoolBreeze AC Services LLC", "coolbreeze-ac-services-llc"],
    ["  Désert   Frôst!! ", "desert-frost"],
    ["مكيفات", "org"],
    ["AB", "org"],
  ])("slugify(%j) = %j", (name, slug) => {
    expect(slugify(name)).toBe(slug);
  });
});
