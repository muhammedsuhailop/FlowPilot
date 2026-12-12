import request from "supertest";
import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { disconnectDatabase, isDatabaseReady } from "../src/db/connection.js";
import { clearTestDatabase, startTestDatabase, stopTestDatabase } from "./helpers/mongo.js";

describe("database connection", () => {
  beforeAll(startTestDatabase);
  afterAll(stopTestDatabase);

  it("connects to the in-memory MongoDB and answers a ping", async () => {
    expect(await isDatabaseReady()).toBe(true);
  });

  it("clears data between tests", async () => {
    const col = mongoose.connection.collection("probe");
    await col.insertOne({ a: 1 });
    expect(await col.countDocuments()).toBe(1);
    await clearTestDatabase();
    expect(await col.countDocuments()).toBe(0);
  });

  it("reports 200 ready on /health/ready while connected", async () => {
    const app = createApp({ corsOrigin: "http://localhost:5173", isReady: isDatabaseReady });
    const res = await request(app).get("/health/ready");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ready" });
  });

  it("reports 503 once the connection is gone", async () => {
    await disconnectDatabase();
    const app = createApp({ corsOrigin: "http://localhost:5173", isReady: isDatabaseReady });
    const res = await request(app).get("/health/ready");
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: "unavailable" });
  });
});
