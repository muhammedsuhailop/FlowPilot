import { Types } from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { SKIP_TENANT_SCOPE, TenantScopeError } from "../src/db/tenancy.js";
import { UserModel } from "../src/models/user.model.js";
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from "./helpers/mongo.js";

const tenantA = new Types.ObjectId();
const tenantB = new Types.ObjectId();

async function seed() {
  await UserModel.create([
    { tenantId: tenantA, email: "owner@a.test", fullName: "A Owner", role: "BUSINESS_OWNER" },
    { tenantId: tenantA, email: "agent@a.test", fullName: "A Agent", role: "SUPPORT_AGENT" },
    { tenantId: tenantB, email: "owner@b.test", fullName: "B Owner", role: "BUSINESS_OWNER" },
  ]);
}

describe("tenantScopePlugin", () => {
  beforeAll(async () => {
    await startTestDatabase();
    await UserModel.init();
  });
  afterAll(stopTestDatabase);
  beforeEach(async () => {
    await clearTestDatabase();
    await seed();
  });

  describe("rejects unscoped queries", () => {
    const unscoped: Array<[string, () => Promise<unknown>]> = [
      ["find", () => UserModel.find({}).exec()],
      ["findOne", () => UserModel.findOne({ email: "owner@b.test" }).exec()],
      ["findById", () => UserModel.findById(new Types.ObjectId()).exec()],
      ["countDocuments", () => UserModel.countDocuments({}).exec()],
      ["distinct", () => UserModel.distinct("email").exec()],
      ["updateOne", () => UserModel.updateOne({}, { fullName: "x" }).exec()],
      ["updateMany", () => UserModel.updateMany({}, { fullName: "x" }).exec()],
      ["findOneAndUpdate", () => UserModel.findOneAndUpdate({}, { fullName: "x" }).exec()],
      ["deleteOne", () => UserModel.deleteOne({}).exec()],
      ["deleteMany", () => UserModel.deleteMany({}).exec()],
      ["findOneAndDelete", () => UserModel.findOneAndDelete({}).exec()],
      ["replaceOne", () => UserModel.replaceOne({}, { fullName: "x" }).exec()],
      ["estimatedDocumentCount", () => UserModel.estimatedDocumentCount().exec()],
      ["aggregate without $match", () => UserModel.aggregate([{ $sort: { email: 1 } }]).exec()],
      [
        "aggregate with tenant only in a later stage",
        () =>
          UserModel.aggregate([{ $sort: { email: 1 } }, { $match: { tenantId: tenantA } }]).exec(),
      ],
    ];

    it.each(unscoped)("%s", async (_name, run) => {
      await expect(run()).rejects.toBeInstanceOf(TenantScopeError);
    });

    it("rejected writes changed nothing", async () => {
      await expect(UserModel.deleteMany({}).exec()).rejects.toThrow(TenantScopeError);
      expect(await UserModel.countDocuments({ tenantId: tenantA })).toBe(2);
      expect(await UserModel.countDocuments({ tenantId: tenantB })).toBe(1);
    });
  });

  it.each([
    ["$ne", { $ne: tenantB }],
    ["$exists", { $exists: true }],
    ["$in", { $in: [tenantA, tenantB] }],
    ["null", null],
    ["non-id string", "tenant-a"],
  ])("rejects a tenantId filter that is not one concrete id (%s)", async (_name, tenantId) => {
    await expect(UserModel.find({ tenantId }).exec()).rejects.toBeInstanceOf(TenantScopeError);
  });

  it("returns only the scoped tenant's documents", async () => {
    const users = await UserModel.find({ tenantId: tenantA }).exec();
    expect(users.map((u) => u.email).sort()).toEqual(["agent@a.test", "owner@a.test"]);
  });

  it("accepts a tenantId given as a 24-hex string", async () => {
    expect(await UserModel.countDocuments({ tenantId: tenantB.toHexString() })).toBe(1);
  });

  it("cannot reach another tenant's document by _id", async () => {
    const bOwner = await UserModel.findOne({ tenantId: tenantB }).exec();
    const leaked = await UserModel.findOne({ _id: bOwner?._id, tenantId: tenantA }).exec();
    expect(leaked).toBeNull();
  });

  it("allows a scoped aggregate", async () => {
    const rows = await UserModel.aggregate<{ _id: string; n: number }>([
      { $match: { tenantId: tenantA } },
      { $group: { _id: "$role", n: { $sum: 1 } } },
    ]).exec();
    expect(rows).toHaveLength(2);
  });

  describe("tenantId is immutable", () => {
    it.each([
      ["$set", { $set: { tenantId: tenantB } }],
      ["top-level", { tenantId: tenantB }],
      ["$unset", { $unset: { tenantId: 1 } }],
      ["$rename", { $rename: { tenantId: "x" } }],
    ])("rejects updates that touch tenantId (%s)", async (_name, update) => {
      await expect(
        UserModel.updateOne({ tenantId: tenantA, email: "owner@a.test" }, update).exec(),
      ).rejects.toBeInstanceOf(TenantScopeError);
    });

    it("rejects aggregation-pipeline updates even when explicitly enabled", async () => {
      // Mongoose 9 already refuses pipeline updates unless `updatePipeline: true` is passed; the
      // plugin must still block them for code that opts in, since a pipeline can rewrite tenantId.
      await expect(
        UserModel.updateOne({ tenantId: tenantA }, [{ $set: { tenantId: tenantB } }], {
          updatePipeline: true,
        }).exec(),
      ).rejects.toBeInstanceOf(TenantScopeError);
      expect(await UserModel.countDocuments({ tenantId: tenantA })).toBe(2);
    });

    it("rejects a replacement that moves the document to another tenant", async () => {
      await expect(
        UserModel.replaceOne(
          { tenantId: tenantA, email: "owner@a.test" },
          { tenantId: tenantB, email: "owner@a.test", fullName: "x", role: "VIEWER" },
        ).exec(),
      ).rejects.toBeInstanceOf(TenantScopeError);
    });

    it("ignores tenantId changes made through document.save()", async () => {
      const user = await UserModel.findOne({ tenantId: tenantA, email: "owner@a.test" }).exec();
      if (!user) throw new Error("seed missing");
      user.tenantId = tenantB;
      user.fullName = "Renamed";
      await user.save();
      const reloaded = await UserModel.findOne({ tenantId: tenantA, email: "owner@a.test" }).exec();
      expect(reloaded?.fullName).toBe("Renamed");
      expect(String(reloaded?.tenantId)).toBe(String(tenantA));
    });
  });

  describe("bulk inserts and writes", () => {
    it("rejects insertMany documents without tenantId, even with lean (no validation)", async () => {
      await expect(
        UserModel.insertMany([{ email: "x@x.test", fullName: "X", role: "VIEWER" }], {
          lean: true,
        }),
      ).rejects.toBeInstanceOf(TenantScopeError);
    });

    it("rejects an unscoped bulkWrite operation", async () => {
      await expect(
        UserModel.bulkWrite([
          { updateOne: { filter: { tenantId: tenantA }, update: { fullName: "ok" } } },
          { deleteMany: { filter: {} } },
        ]),
      ).rejects.toBeInstanceOf(TenantScopeError);
      expect(await UserModel.countDocuments({ tenantId: tenantB })).toBe(1);
    });

    it("rejects a bulkWrite insert without tenantId", async () => {
      await expect(
        UserModel.bulkWrite([
          { insertOne: { document: { email: "y@y.test", fullName: "Y", role: "VIEWER" } } },
        ]),
      ).rejects.toBeInstanceOf(TenantScopeError);
    });

    it("rejects creating a document without tenantId", async () => {
      await expect(
        UserModel.create({ email: "z@z.test", fullName: "Z", role: "VIEWER" }),
      ).rejects.toThrow(/tenantId/);
    });
  });

  it("allows a deliberate cross-tenant query with skipTenantScope", async () => {
    const all = await UserModel.find({}).setOptions(SKIP_TENANT_SCOPE).exec();
    expect(all).toHaveLength(3);
  });
});
