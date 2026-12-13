import type { AssignableRole } from "@flowpilot/shared-types";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { REFRESH_COOKIE } from "../src/auth/auth.routes.js";
import { SKIP_TENANT_SCOPE } from "../src/db/tenancy.js";
import { InvitationModel } from "../src/models/invitation.model.js";
import { OrganizationModel } from "../src/models/organization.model.js";
import { SessionModel } from "../src/models/session.model.js";
import { UserModel } from "../src/models/user.model.js";
import { testApp } from "./helpers/app.js";
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from "./helpers/mongo.js";

const app = testApp();
const PASSWORD = "correct horse battery staple";
const NEW_PASSWORD = "a brand new invitee password";

interface Owner {
  token: string;
  userId: string;
  tenantId: string;
}

async function registerOwner(
  org = "CoolBreeze AC",
  email = "owner@coolbreeze.test",
): Promise<Owner> {
  const res = await request(app)
    .post("/api/auth/register")
    .send({ organizationName: org, fullName: "Owner", email, password: PASSWORD });
  expect(res.status).toBe(201);
  return {
    token: res.body.accessToken,
    userId: res.body.user.id,
    tenantId: res.body.organization.id,
  };
}

const as = (token: string) => ({ Authorization: `Bearer ${token}` });

function invite(token: string, body: Record<string, unknown>) {
  return request(app).post("/api/users/invites").set(as(token)).send(body);
}

const tokenFrom = (inviteUrl: string) => new URL(inviteUrl).hash.replace(/^#token=/, "");

function accept(inviteToken: string, password = NEW_PASSWORD, extra: Record<string, unknown> = {}) {
  return request(app)
    .post("/api/auth/invites/accept")
    .send({ token: inviteToken, password, ...extra });
}

/** Invite + accept; returns the new member's id and access token. */
async function addMember(by: string, role: AssignableRole, email: string) {
  const inv = await invite(by, { email, fullName: `${role} person`, role });
  expect(inv.status).toBe(201);
  const acc = await accept(tokenFrom(inv.body.inviteUrl));
  expect(acc.status).toBe(201);
  return { id: inv.body.user.id as string, token: acc.body.accessToken as string };
}

const login = (email: string, password = NEW_PASSWORD) =>
  request(app).post("/api/auth/login").send({ email, password });

describe("user management", () => {
  beforeAll(async () => {
    await startTestDatabase();
    await Promise.all([
      OrganizationModel.init(),
      UserModel.init(),
      SessionModel.init(),
      InvitationModel.init(),
    ]);
  });
  afterAll(stopTestDatabase);
  beforeEach(clearTestDatabase);

  describe("inviting", () => {
    it("creates an INVITED user and a one-time link in the URL fragment", async () => {
      const owner = await registerOwner();
      const res = await invite(owner.token, {
        email: "Agent@CoolBreeze.test",
        fullName: "Sam Agent",
        role: "SUPPORT_AGENT",
      });
      expect(res.status).toBe(201);
      expect(res.headers["cache-control"]).toBe("no-store");
      expect(res.body.user).toMatchObject({
        email: "agent@coolbreeze.test",
        role: "SUPPORT_AGENT",
        status: "INVITED",
      });
      expect(res.body.inviteUrl).toMatch(
        /^http:\/\/localhost:5173\/accept-invite#token=[0-9a-f]{24}\.[A-Za-z0-9_-]{43}$/,
      );
      const hours = (Date.parse(res.body.expiresAt) - Date.now()) / 3_600_000;
      expect(hours).toBeGreaterThan(71.9);
      expect(hours).toBeLessThanOrEqual(72);

      // Only the HMAC is stored, never the secret from the link.
      const secret = tokenFrom(res.body.inviteUrl).split(".")[1] ?? "";
      const stored = await InvitationModel.find({}).setOptions(SKIP_TENANT_SCOPE).lean().exec();
      expect(stored).toHaveLength(1);
      expect(JSON.stringify(stored)).not.toContain(secret);
    });

    it("lists the team with pending invite expiry, scoped to the caller's tenant", async () => {
      const owner = await registerOwner();
      const other = await registerOwner("Desert Frost", "owner@desertfrost.test");
      await invite(owner.token, { email: "v@coolbreeze.test", fullName: "V", role: "VIEWER" });
      await invite(other.token, { email: "x@desertfrost.test", fullName: "X", role: "VIEWER" });

      const res = await request(app).get("/api/users").set(as(owner.token));
      expect(res.status).toBe(200);
      const emails = (res.body.users as Array<{ email: string }>).map((u) => u.email);
      expect(emails).toEqual(["owner@coolbreeze.test", "v@coolbreeze.test"]);
      expect(res.body.users[1].inviteExpiresAt).toBeDefined();
      expect(res.body.users[0].inviteExpiresAt).toBeUndefined();
    });

    it("rejects duplicate emails, even across tenants", async () => {
      const owner = await registerOwner();
      await registerOwner("Desert Frost", "owner@desertfrost.test");
      const res = await invite(owner.token, {
        email: "OWNER@desertfrost.test",
        fullName: "Dup",
        role: "VIEWER",
      });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("EMAIL_TAKEN");
    });

    it("never lets anyone invite an owner or smuggle a tenantId", async () => {
      const owner = await registerOwner();
      for (const body of [
        { email: "o2@x.test", fullName: "O2", role: "BUSINESS_OWNER" },
        { email: "t@x.test", fullName: "T", role: "VIEWER", tenantId: owner.tenantId },
      ]) {
        const res = await invite(owner.token, body);
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe("VALIDATION_ERROR");
      }
    });

    it("lets admins invite up to their own rank, and refuses agents and viewers (US-1.2)", async () => {
      const owner = await registerOwner();
      const admin = await addMember(owner.token, "BUSINESS_ADMIN", "admin@x.test");
      const agent = await addMember(owner.token, "SUPPORT_AGENT", "agent@x.test");
      const viewer = await addMember(owner.token, "VIEWER", "viewer@x.test");

      expect(
        (await invite(admin.token, { email: "a2@x.test", fullName: "A2", role: "BUSINESS_ADMIN" }))
          .status,
      ).toBe(201);
      for (const t of [agent.token, viewer.token]) {
        const res = await invite(t, { email: "z@x.test", fullName: "Z", role: "VIEWER" });
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe("FORBIDDEN");
        expect((await request(app).get("/api/users").set(as(t))).status).toBe(403);
      }
    });

    it("leaves invited users unable to sign in until they accept", async () => {
      const owner = await registerOwner();
      await invite(owner.token, { email: "pending@x.test", fullName: "P", role: "VIEWER" });
      const res = await login("pending@x.test", "anything at all here");
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
    });
  });

  describe("accepting", () => {
    it("previews the invite, then activates the account and signs the user in", async () => {
      const owner = await registerOwner();
      const inv = await invite(owner.token, {
        email: "agent@x.test",
        fullName: "Sam Agent",
        role: "SUPPORT_AGENT",
      });
      const token = tokenFrom(inv.body.inviteUrl);

      const preview = await request(app).post("/api/auth/invites/preview").send({ token });
      expect(preview.status).toBe(200);
      expect(preview.body).toMatchObject({
        email: "agent@x.test",
        fullName: "Sam Agent",
        role: "SUPPORT_AGENT",
        organizationName: "CoolBreeze AC",
      });

      const res = await accept(token, NEW_PASSWORD, { fullName: "Samira Agent" });
      expect(res.status).toBe(201);
      expect(res.body.user).toMatchObject({
        role: "SUPPORT_AGENT",
        status: "ACTIVE",
        fullName: "Samira Agent",
      });
      expect(res.body.organization.id).toBe(owner.tenantId);
      expect(
        ([] as string[])
          .concat(res.headers["set-cookie"] ?? [])
          .some((c) => c.startsWith(`${REFRESH_COOKIE}=`)),
      ).toBe(true);

      expect((await request(app).get("/api/me").set(as(res.body.accessToken))).status).toBe(200);
      expect((await login("agent@x.test")).status).toBe(200);
    });

    it("works exactly once, even under concurrency", async () => {
      const owner = await registerOwner();
      const inv = await invite(owner.token, { email: "a@x.test", fullName: "A", role: "VIEWER" });
      const token = tokenFrom(inv.body.inviteUrl);
      const results = await Promise.all([accept(token), accept(token, "another strong password")]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
      expect((await accept(token)).body.error.code).toBe("INVALID_INVITE");
      expect((await request(app).post("/api/auth/invites/preview").send({ token })).status).toBe(
        400,
      );
    });

    it.each([
      ["garbage", "not-a-token"],
      ["a forged secret", "6650c2f1a3b4c5d6e7f80911." + "A".repeat(43)],
    ])("rejects %s with a generic error", async (_name, token) => {
      await registerOwner();
      const res = await accept(token);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("INVALID_INVITE");
    });

    it("rejects expired links", async () => {
      const owner = await registerOwner();
      const inv = await invite(owner.token, { email: "a@x.test", fullName: "A", role: "VIEWER" });
      // expiresAt is immutable through Mongoose; age it through the driver for the test.
      await InvitationModel.collection.updateMany(
        {},
        { $set: { expiresAt: new Date(Date.now() - 1000) } },
      );
      expect((await accept(tokenFrom(inv.body.inviteUrl))).status).toBe(400);
    });

    it("enforces the password policy", async () => {
      const owner = await registerOwner();
      const inv = await invite(owner.token, { email: "a@x.test", fullName: "A", role: "VIEWER" });
      const res = await accept(tokenFrom(inv.body.inviteUrl), "short");
      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body)).not.toContain('short"');
      // A rejected attempt does not burn the link.
      expect((await accept(tokenFrom(inv.body.inviteUrl))).status).toBe(201);
    });

    it("refuses invites into a suspended organization", async () => {
      const owner = await registerOwner();
      const inv = await invite(owner.token, { email: "a@x.test", fullName: "A", role: "VIEWER" });
      await OrganizationModel.updateOne({}, { status: "SUSPENDED" }).exec();
      const res = await accept(tokenFrom(inv.body.inviteUrl));
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("ORGANIZATION_SUSPENDED");
    });

    it("resending invalidates the old link; cancelling frees the email", async () => {
      const owner = await registerOwner();
      const first = await invite(owner.token, { email: "a@x.test", fullName: "A", role: "VIEWER" });
      const resent = await request(app)
        .post(`/api/users/${first.body.user.id}/invites`)
        .set(as(owner.token));
      expect(resent.status).toBe(201);
      expect((await accept(tokenFrom(first.body.inviteUrl))).status).toBe(400);

      const cancel = await request(app)
        .delete(`/api/users/${first.body.user.id}/invite`)
        .set(as(owner.token));
      expect(cancel.status).toBe(204);
      expect((await accept(tokenFrom(resent.body.inviteUrl))).status).toBe(400);
      expect(
        (await invite(owner.token, { email: "a@x.test", fullName: "A", role: "VIEWER" })).status,
      ).toBe(201);
    });

    it("cannot cancel or resend for users who already joined", async () => {
      const owner = await registerOwner();
      const member = await addMember(owner.token, "VIEWER", "v@x.test");
      expect(
        (await request(app).delete(`/api/users/${member.id}/invite`).set(as(owner.token))).status,
      ).toBe(409);
      expect(
        (await request(app).post(`/api/users/${member.id}/invites`).set(as(owner.token))).status,
      ).toBe(409);
    });
  });

  describe("changing roles and status", () => {
    const patch = (token: string, id: string, what: "role" | "status", body: object) =>
      request(app).patch(`/api/users/${id}/${what}`).set(as(token)).send(body);

    it("applies a role change immediately by ending the user's sessions", async () => {
      const owner = await registerOwner();
      const agent = await addMember(owner.token, "SUPPORT_AGENT", "agent@x.test");

      const res = await patch(owner.token, agent.id, "role", { role: "BUSINESS_ADMIN" });
      expect(res.status).toBe(200);
      expect(res.body.user.role).toBe("BUSINESS_ADMIN");

      const stale = await request(app).get("/api/me").set(as(agent.token));
      expect(stale.status).toBe(401);
      expect(stale.body.error.code).toBe("SESSION_REVOKED");
      expect((await login("agent@x.test")).body.user.role).toBe("BUSINESS_ADMIN");
    });

    it("enforces the hierarchy: never the owner, never self, never above the actor", async () => {
      const owner = await registerOwner();
      const admin = await addMember(owner.token, "BUSINESS_ADMIN", "admin@x.test");
      const admin2 = await addMember(owner.token, "BUSINESS_ADMIN", "admin2@x.test");

      const onOwner = await patch(admin.token, owner.userId, "role", { role: "VIEWER" });
      expect(onOwner.status).toBe(403);
      expect(onOwner.body.error.code).toBe("ROLE_NOT_ALLOWED");
      expect(
        (await patch(admin.token, owner.userId, "status", { status: "DISABLED" })).status,
      ).toBe(403);

      const self = await patch(admin.token, admin.id, "role", { role: "VIEWER" });
      expect(self.status).toBe(403);
      expect(self.body.error.code).toBe("CANNOT_MODIFY_SELF");
      expect(
        (await patch(owner.token, owner.userId, "status", { status: "DISABLED" })).status,
      ).toBe(403);

      expect((await patch(owner.token, admin.id, "role", { role: "BUSINESS_OWNER" })).status).toBe(
        400,
      );
      // Peers of equal rank may be managed (the owner can always step in).
      expect((await patch(admin.token, admin2.id, "role", { role: "SUPPORT_AGENT" })).status).toBe(
        200,
      );
    });

    it("disabling ends sessions and blocks login; re-enabling restores access", async () => {
      const owner = await registerOwner();
      const agent = await addMember(owner.token, "SUPPORT_AGENT", "agent@x.test");

      expect((await patch(owner.token, agent.id, "status", { status: "DISABLED" })).status).toBe(
        200,
      );
      expect((await request(app).get("/api/me").set(as(agent.token))).status).toBe(401);
      const blocked = await login("agent@x.test");
      expect(blocked.status).toBe(403);
      expect(blocked.body.error.code).toBe("ACCOUNT_DISABLED");

      expect((await patch(owner.token, agent.id, "status", { status: "ACTIVE" })).status).toBe(200);
      expect((await login("agent@x.test")).status).toBe(200);
    });

    it("does not activate invited users through the status endpoint", async () => {
      const owner = await registerOwner();
      const inv = await invite(owner.token, { email: "a@x.test", fullName: "A", role: "VIEWER" });
      const res = await patch(owner.token, inv.body.user.id, "status", { status: "ACTIVE" });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("NOT_ACTIVATED");
    });

    it("cannot touch users of another tenant (US-1.3)", async () => {
      const a = await registerOwner();
      const b = await registerOwner("Desert Frost", "owner@desertfrost.test");
      const bMember = await addMember(b.token, "SUPPORT_AGENT", "agent@desertfrost.test");

      for (const res of [
        await patch(a.token, bMember.id, "role", { role: "VIEWER" }),
        await patch(a.token, bMember.id, "status", { status: "DISABLED" }),
        await request(app).post(`/api/users/${bMember.id}/invites`).set(as(a.token)),
        await request(app).delete(`/api/users/${bMember.id}/invite`).set(as(a.token)),
        await patch(a.token, "not-an-id", "role", { role: "VIEWER" }),
      ]) {
        expect(res.status).toBe(404);
        expect(res.body.error.code).toBe("USER_NOT_FOUND");
      }
      expect((await request(app).get("/api/me").set(as(bMember.token))).body.user.role).toBe(
        "SUPPORT_AGENT",
      );
    });
  });
});
