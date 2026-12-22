import { defineConfig } from "vitest/config";

import unit from "./vitest.config.mjs";

// Needs the local stack (`npm run stack`), so it is not part of `npm test`.
export default defineConfig({
  resolve: unit.resolve,
  test: {
    environment: "node",
    include: ["tests/stack/**/*.test.ts"],
    globalSetup: ["tests/stack/setup.ts"],
    // They share the three salons, and each leaves them as it found them.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
