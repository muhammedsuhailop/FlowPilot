import { Types } from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { OrganizationModel } from "../src/models/organization.model.js";
import { UserModel } from "../src/models/user.model.js";
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from "./helpers/mongo.js";

describe("models", () => {
  beforeAll(async () => {
    await startTestDatabase();
    await Promise.all([OrganizationModel.init(), UserModel.init()]);
  });
  afterAll(stopTestDatabase);
  beforeEach(clearTestDatabase);

  describe("Organization", () => {
    it("applies UAE defaults and default operating hours", async () => {
      const org = await OrganizationModel.create({ name: "CoolBreeze AC", slug: "coolbreeze" });
      expect(org.currency).toBe("AED");
      expect(org.timezone).toBe("Asia/Dubai");
      expect(org.status).toBe("ACTIVE");
      expect(org.operatingHours.days).toEqual(["MON", "TUE", "WED", "THU", "FRI", "SAT"]);
      expect(org.operatingHours.start).toBe("08:00");
      expect(org.operatingHours.end).toBe("20:00");
    });

    it("enforces a unique, URL-safe slug", async () => {
      await OrganizationModel.create({ name: "CoolBreeze AC", slug: "CoolBreeze" });
      await expect(
        OrganizationModel.create({ name: "Another", slug: "coolbreeze" }),
      ).rejects.toThrow(/duplicate key/);
      await expect(
        OrganizationModel.create({ name: "Bad Slug", slug: "bad slug!" }),
      ).rejects.toThrow(/slug/);
    });

    it("rejects operating hours that end before they start", async () => {
      await expect(
        OrganizationModel.create({
          name: "Night Owl",
          slug: "night-owl",
          operatingHours: { start: "20:00", end: "08:00" },
        }),
      ).rejects.toThrow(/end must be after/);
    });

    it("rejects duplicate or empty operating days", async () => {
      await expect(
        OrganizationModel.create({
          name: "Dup Days",
          slug: "dup-days",
          operatingHours: { days: ["MON", "MON"] },
        }),
      ).rejects.toThrow(/unique days/);
    });

    it("serializes with id and without _id/__v", async () => {
      const org = await OrganizationModel.create({ name: "CoolBreeze AC", slug: "coolbreeze" });
      const json = org.toJSON() as unknown as Record<string, unknown>;
      expect(json.id).toBe(String(org._id));
      expect(json).not.toHaveProperty("_id");
      expect(json).not.toHaveProperty("__v");
    });
  });

  describe("User", () => {
    const tenantId = new Types.ObjectId();

    it("normalizes email to lowercase and trims it", async () => {
      const user = await UserModel.create({
        tenantId,
        email: "  Owner@CoolBreeze.TEST ",
        fullName: "Owner",
        role: "BUSINESS_OWNER",
      });
      expect(user.email).toBe("owner@coolbreeze.test");
      expect(user.status).toBe("ACTIVE");
    });

    it("keeps email unique across tenants", async () => {
      await UserModel.create({ tenantId, email: "a@x.test", fullName: "A", role: "VIEWER" });
      await expect(
        UserModel.create({
          tenantId: new Types.ObjectId(),
          email: "A@x.test",
          fullName: "A2",
          role: "VIEWER",
        }),
      ).rejects.toThrow(/duplicate key/);
    });

    it("rejects unknown roles and malformed emails", async () => {
      await expect(
        UserModel.create({
          tenantId,
          email: "a@x.test",
          fullName: "A",
          role: "PLATFORM_ADMIN" as never,
        }),
      ).rejects.toThrow(/role/);
      await expect(
        UserModel.create({ tenantId, email: "not-an-email", fullName: "A", role: "VIEWER" }),
      ).rejects.toThrow(/email/);
    });

    it("never returns or serializes passwordHash unless explicitly selected", async () => {
      const created = await UserModel.create({
        tenantId,
        email: "a@x.test",
        fullName: "A",
        role: "VIEWER",
        passwordHash: "argon2-hash-placeholder",
      });
      expect(created.toJSON()).not.toHaveProperty("passwordHash");

      const loaded = await UserModel.findOne({ tenantId, email: "a@x.test" }).exec();
      expect(loaded?.passwordHash).toBeUndefined();

      const withHash = await UserModel.findOne({ tenantId, email: "a@x.test" })
        .select("+passwordHash")
        .exec();
      expect(withHash?.passwordHash).toBe("argon2-hash-placeholder");
      expect(withHash?.toJSON()).not.toHaveProperty("passwordHash");
    });
  });
});
