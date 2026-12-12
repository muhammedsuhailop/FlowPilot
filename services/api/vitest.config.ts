import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Pin mongodb-memory-server so every invocation (root `npm test`, `npx vitest` inside the
// workspace, CI) uses the same mongod build and the same cache. Without this the cache location
// depends on the working directory, which triggered a second ~700 MB download and a stale lock.
// Set on process.env (not test.env): globalSetup starts mongod in the main vitest process, where
// test.env does not apply. Values already in the environment (e.g. CI overrides) win.
// 8.0.40 matches the mongo:8.0 image in docker-compose.yml at the time of pinning.
process.env.MONGOMS_VERSION ??= "8.0.40";
process.env.MONGOMS_DOWNLOAD_DIR ??= fileURLToPath(
  new URL("../../node_modules/.cache/mongodb-memory-server", import.meta.url),
);

export default defineConfig({
  test: {
    // One mongod per run, started (and on first run downloaded) outside any hook timeout.
    globalSetup: ["./tests/global-setup.ts"],
    hookTimeout: 30_000,
    testTimeout: 30_000,
  },
});
