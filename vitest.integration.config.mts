import { defineConfig } from "vitest/config";

import unit from "./vitest.config.mjs";

// Needs Docker (or a disposable DATABASE_URL), so it is not part of `npm test`.
export default defineConfig({
  resolve: unit.resolve,
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    globalSetup: ["tests/integration/setup.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
