/** Running the app itself from a script, with settings of the script's own. */

import { spawn } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../..", import.meta.url));

/** Runs a Next.js command until it ends, and answers with its exit code. */
export function runNext(args, env) {
  const bin = join(root, "node_modules", "next", "dist", "bin", "next");
  const child = spawn(process.execPath, [bin, ...args], {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: "inherit",
  });
  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", (code) => resolve(code ?? 1));
  });
}

/** Builds the app for production, then serves it. */
export async function serveApp(args, env) {
  return (await runNext(["build"], env)) || (await runNext(["start", ...args], env));
}
