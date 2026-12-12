import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createOrganization,
  findOrganization,
} from "../src/repositories/organization.repository.js";
import {
  createUser,
  findUserByEmailForLogin,
  findUserById,
  listUsers,
} from "../src/repositories/user.repository.js";
import { OrganizationModel } from "../src/models/organization.model.js";
import { UserModel } from "../src/models/user.model.js";
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from "./helpers/mongo.js";

describe("repositories", () => {
  beforeAll(async () => {
    await startTestDatabase();
    await Promise.all([OrganizationModel.init(), UserModel.init()]);
  });
  afterAll(stopTestDatabase);
  beforeEach(clearTestDatabase);

  async function twoTenants() {
    const a = await createOrganization({ name: "CoolBreeze AC", slug: "coolbreeze" });
    const b = await createOrganization({ name: "DesertFrost", slug: "desertfrost" });
    const aOwner = await createUser(a.tenantId, {
      email: "owner@coolbreeze.test",
      fullName: "A Owner",
      role: "BUSINESS_OWNER",
      passwordHash: "hash-a",
    });
    const bOwner = await createUser(b.tenantId, {
      email: "owner@desertfrost.test",
      fullName: "B Owner",
      role: "BUSINESS_OWNER",
    });
    return { a, b, aOwner, bOwner };
  }

  it("creates an organization whose _id is the tenantId", async () => {
    const { a } = await twoTenants();
    expect(String(a.tenantId)).toBe(String(a.organization._id));
    expect((await findOrganization(a.tenantId))?.slug).toBe("coolbreeze");
  });

  it("finds a user by id only within the caller's tenant", async () => {
    const { a, b, bOwner } = await twoTenants();
    expect(await findUserById(b.tenantId, String(bOwner._id))).not.toBeNull();
    expect(await findUserById(a.tenantId, String(bOwner._id))).toBeNull();
  });

  it("returns null instead of throwing for malformed ids", async () => {
    const { a } = await twoTenants();
    expect(await findUserById(a.tenantId, "not-an-id")).toBeNull();
  });

  it("lists only the caller's tenant users", async () => {
    const { a } = await twoTenants();
    const users = await listUsers(a.tenantId);
    expect(users.map((u) => u.email)).toEqual(["owner@coolbreeze.test"]);
  });

  it("looks up login accounts across tenants, case-insensitively, with the hash", async () => {
    await twoTenants();
    const user = await findUserByEmailForLogin("  OWNER@CoolBreeze.test ");
    expect(user?.passwordHash).toBe("hash-a");
    expect(await findUserByEmailForLogin("nobody@x.test")).toBeNull();
  });
});
