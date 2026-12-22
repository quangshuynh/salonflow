import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // What a failed browser test leaves behind.
    "test-results/**",
    "playwright-report/**",
    // Generated promo video work, gitignored but present on some machines.
    "brag-output/**",
  ]),
]);

export default eslintConfig;
