import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // mongodb-memory-server downloads the mongod binary on first use (CI) and can start/stop
    // slowly on loaded machines, so hooks get generous headroom; tests themselves stay tight.
    hookTimeout: 120_000,
    testTimeout: 30_000,
  },
});
