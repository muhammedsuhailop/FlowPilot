import { MongoMemoryServer } from "mongodb-memory-server";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    mongoUri: string;
  }
}

/**
 * Starts one in-memory mongod for the whole test run. It runs outside per-hook timeouts, so a
 * cold binary download (hundreds of MB on Windows) cannot be killed partway and leave a stale
 * download lock. Test files share the server but each uses its own database.
 */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const server = await MongoMemoryServer.create();
  project.provide("mongoUri", server.getUri());
  return async () => {
    await server.stop();
  };
}
