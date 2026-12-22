/**
 * Lets a script import the app's own TypeScript. Node strips the types by
 * itself; what it doesn't know is that "@/lib/log" means src/lib/log.ts.
 *
 * Import this first, then reach for the app with `await import(...)`: plain
 * imports are looked up before anything here has run.
 */

import { registerHooks } from "node:module";

const src = new URL("../../src/", import.meta.url);

registerHooks({
  resolve(specifier, context, nextResolve) {
    const own = specifier.startsWith("@/");
    return nextResolve(own ? new URL(`${specifier.slice(2)}.ts`, src).href : specifier, context);
  },
});
