import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { inject } from "vitest";
import { connectDatabase, disconnectDatabase } from "../../src/db/connection.js";

/**
 * Connect to the run-wide in-memory mongod (see tests/global-setup.ts) using a fresh database,
 * so test files running in parallel never see each other's data. No Docker needed.
 */
export async function startTestDatabase(): Promise<void> {
  const uri = new URL(inject("mongoUri"));
  uri.pathname = `/test_${randomUUID().replaceAll("-", "")}`;
  await connectDatabase(uri.toString());
}

/** Drop all data between tests while keeping indexes and the connection. */
export async function clearTestDatabase(): Promise<void> {
  const collections = await mongoose.connection.db?.collections();
  await Promise.all((collections ?? []).map((c) => c.deleteMany({})));
}

export async function stopTestDatabase(): Promise<void> {
  if (mongoose.connection.readyState === mongoose.ConnectionStates.connected) {
    await mongoose.connection.dropDatabase();
  }
  await disconnectDatabase();
}
