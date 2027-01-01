#!/usr/bin/env node
// The demo as somebody trying it sees it: a production build with made-up
// data, and no accounts, database or settings.
//
//   npm run demo
//   npm run demo -- --port 3110 --clock 2026-06-17T20:00:00Z
//
// --clock pins what the demo takes for now, so that every run looks the same.

import { parseArgs } from "node:util";

import { serveApp } from "./lib/app.mjs";

const { values } = parseArgs({
  options: { port: { type: "string", default: "3000" }, clock: { type: "string" } },
});
if (values.clock && Number.isNaN(Date.parse(values.clock))) {
  console.error(`"${values.clock}" isn't a time. Try 2026-06-17T20:00:00Z.`);
  process.exit(1);
}

process.exitCode = await serveApp(["--port", values.port], {
  NEXT_PUBLIC_DEMO_MODE: "true",
  ...(values.clock && { SALONFLOW_DEMO_CLOCK: values.clock }),
});
