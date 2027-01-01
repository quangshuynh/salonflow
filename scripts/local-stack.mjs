#!/usr/bin/env node
// SalonFlow with a real database and real sign-in, all on this machine.
//
//   npm run stack         start it, and make three salons to try it with
//   npm run stack:dev     run the app against it
//   npm run stack:serve   the same, as a production build
//   npm run stack:mail    send the email that is due to the local inbox
//   npm run stack:reset   apply the migrations afresh and make the salons again
//   npm run stack:stop    stop it; what's in it is kept for next time
//
// Needs Docker. See docs/local-stack.md.

import { relative } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { parseArgs } from "node:util";

import { root, runNext, serveApp } from "./lib/app.mjs";
import {
  appEnv,
  findSalons,
  findStack,
  forgetSalons,
  makeSalons,
  StackError,
  supabaseCli,
} from "./lib/local-stack.mjs";
import { startUnreliableApi } from "./lib/unreliable-api.mjs";

const [command = "start", ...rest] = process.argv.slice(2);

const commands = {
  async start() {
    let stack = findStack();
    if (!stack) {
      if (supabaseCli("start").status !== 0) {
        throw new StackError("The stack didn't start. Is Docker running?");
      }
      stack = findStack();
    }
    await ensureSalons(stack);
  },

  async reset() {
    if (supabaseCli("db reset --local").status !== 0) {
      throw new StackError("The database wasn't reset. Is the stack running?");
    }
    forgetSalons();
    await ensureSalons(findStack());
  },

  async dev() {
    process.exitCode = await runNext(["dev", ...rest], appEnv(runningStack()));
  },

  async serve() {
    const { values } = parseArgs({
      args: rest,
      options: {
        port: { type: "string", default: "3000" },
        // For browser tests of what happens when the database doesn't answer.
        "unreliable-api": { type: "string" },
      },
    });
    const stack = runningStack();
    const unreliable = values["unreliable-api"];
    const url = unreliable ? await startUnreliableApi(stack.url, Number(unreliable)) : stack.url;
    process.exit(await serveApp(["--port", values.port], appEnv({ ...stack, url })));
  },

  async mail() {
    const { values } = parseArgs({
      args: rest,
      options: {
        // Where the app is, for the links in the emails.
        site: { type: "string", default: "http://localhost:3000" },
        watch: { type: "boolean", default: false },
      },
    });
    const stack = runningStack();
    // Loads the app's own code, which nothing else here needs.
    const { sendLocalMail } = await import("./lib/local-mail.mjs");
    console.log(`Email goes to ${stack.mailbox} and nowhere else.`);
    do {
      const { simulated, retried, failed } = await sendLocalMail(stack, values.site);
      if (simulated + retried + failed > 0 || !values.watch) {
        console.log(`${simulated} put in the inbox, ${retried} to try again, ${failed} given up on.`);
      }
      if (values.watch) await wait(5000);
    } while (values.watch);
  },

  stop() {
    process.exitCode = supabaseCli("stop").status ?? 1;
  },
};

function runningStack() {
  const stack = findStack();
  if (!stack) throw new StackError("The stack isn't running. Start it: npm run stack");
  return stack;
}

async function ensureSalons(stack) {
  const existing = await findSalons();
  if (existing) {
    console.log(`\n${existing.salons.length} salons are already there.`);
    return;
  }
  const { salons, file } = await makeSalons(stack);
  console.log(`\nMade ${salons.length} salons that have nothing to do with each other:`);
  for (const { name, email, bookingPage } of salons) {
    console.log(`  ${name}\n    owner    ${email}\n    booking  ${bookingPage}`);
  }
  console.log(
    `\nTheir passwords are in ${relative(root, file)}.` +
      `\nNow run the app with: npm run stack:dev`
  );
}

try {
  const run = commands[command];
  if (!run) throw new StackError(`Unknown command "${command}".`);
  await run();
} catch (error) {
  if (!(error instanceof StackError)) throw error;
  console.error(`\n${error.message}`);
  process.exitCode = 1;
}
