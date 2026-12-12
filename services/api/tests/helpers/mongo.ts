import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { connectDatabase, disconnectDatabase } from "../../src/db/connection.js";

let server: MongoMemoryServer | undefined;

/** Start an isolated in-memory MongoDB and connect mongoose to it. No Docker needed. */
export async function startTestDatabase(): Promise<void> {
  server = await MongoMemoryServer.create();
  await connectDatabase(server.getUri("flowpilot_test"));
}

/** Drop all data between tests while keeping indexes and the connection. */
export async function clearTestDatabase(): Promise<void> {
  const collections = await mongoose.connection.db?.collections();
  await Promise.all((collections ?? []).map((c) => c.deleteMany({})));
}

export async function stopTestDatabase(): Promise<void> {
  await disconnectDatabase();
  await server?.stop();
  server = undefined;
}
