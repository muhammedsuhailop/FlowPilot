import mongoose from "mongoose";

// Fail fast on unknown query fields instead of silently dropping filters; a dropped filter on a
// tenant-owned collection would widen the query across tenants.
mongoose.set("strictQuery", true);

export interface ConnectOptions {
  serverSelectionTimeoutMS?: number;
}

export async function connectDatabase(uri: string, options: ConnectOptions = {}): Promise<void> {
  if (mongoose.connection.readyState === mongoose.ConnectionStates.connected) return;
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: options.serverSelectionTimeoutMS ?? 5000,
  });
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState === mongoose.ConnectionStates.disconnected) return;
  await mongoose.disconnect();
}

/** True only when the driver is connected and the server answers a ping. */
export async function isDatabaseReady(): Promise<boolean> {
  if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected) return false;
  try {
    await mongoose.connection.db?.admin().ping();
    return true;
  } catch {
    return false;
  }
}
