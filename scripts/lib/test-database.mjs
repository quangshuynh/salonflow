// A throwaway PostgreSQL with the real migrations applied, shared by the SQL
// suites (scripts/run-db-tests.mjs) and the integration tests
// (tests/integration). Two modes:
//
//   default           a Docker container, removed afterwards
//   DATABASE_URL set  an existing *disposable* database, via local psql

import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));
const IMAGE = process.env.SALONFLOW_TEST_PG_IMAGE ?? "postgres:17-alpine";
const READY_TIMEOUT_MS = 90_000;

export class DatabaseError extends Error {}

function filesIn(dir, predicate = () => true) {
  const absolute = join(root, "supabase", dir);
  return readdirSync(absolute)
    .filter((name) => name.endsWith(".sql") && predicate(name))
    .sort()
    .map((name) => ({ label: `${dir}/${name}`, path: join(absolute, name) }));
}

/** The test-only platform shim and assertion helpers. */
export function shimFiles() {
  return filesIn("tests", (name) => !name.endsWith("_test.sql"));
}

/**
 * Every migration in order. With `upgradeFixtures`, a file in tests/upgrade
 * runs straight after the migration whose number it carries, so the later
 * ones are applied to a database that already has data in it.
 */
export function migrationFiles({ upgradeFixtures = false } = {}) {
  const fixtures = upgradeFixtures ? filesIn("tests/upgrade") : [];
  return filesIn("migrations").flatMap((migration) => {
    const number = basename(migration.path).slice(0, 4);
    return [
      migration,
      ...fixtures.filter(({ path }) => basename(path).startsWith(`${number}_`)),
    ];
  });
}

export function suiteFiles() {
  return filesIn("tests", (name) => name.endsWith("_test.sql"));
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function docker(args, options = {}) {
  return spawnSync("docker", args, { encoding: "utf8", ...options });
}

/** The command that opens psql, reading SQL from stdin. */
export function psqlCommand(container, flags = []) {
  const common = ["-v", "ON_ERROR_STOP=1", ...flags, "-f", "-"];
  return process.env.DATABASE_URL
    ? { command: "psql", args: [process.env.DATABASE_URL, ...common] }
    : {
        command: "docker",
        args: ["exec", "-i", container, "psql", "-U", "postgres", "-d", "postgres", ...common],
      };
}

/** Runs files one psql session each, echoing assertions, stopping on failure. */
export function runFiles(container, files, { quiet = false } = {}) {
  const { command, args } = psqlCommand(container);
  for (const { label, path } of files) {
    if (!quiet) console.error(`\n── ${label} ${"─".repeat(Math.max(0, 58 - label.length))}`);
    const result = spawnSync(command, args, {
      input: readFileSync(path, "utf8"),
      stdio: ["pipe", "ignore", quiet ? "pipe" : "inherit"],
      encoding: "utf8",
    });
    if (result.error) {
      throw new DatabaseError(`Could not run psql: ${result.error.message}`);
    }
    if (result.status !== 0) {
      throw new DatabaseError(`FAILED in ${label}${quiet ? `\n${result.stderr}` : ""}`);
    }
  }
}

/** Starts a container unless DATABASE_URL points somewhere already. */
export function startDatabase(container) {
  if (process.env.DATABASE_URL) {
    console.error("Using DATABASE_URL via local psql.");
    return;
  }
  if (docker(["info"]).status !== 0) {
    throw new DatabaseError(
      "Docker is not available.\n" +
        "Start Docker Desktop and retry, or point the tests at an existing\n" +
        "disposable PostgreSQL instead by setting DATABASE_URL."
    );
  }

  docker(["rm", "-f", container], { stdio: "ignore" });

  console.error(`Starting ${IMAGE} as ${container}...`);
  // No password, and none needed: the container publishes no port, psql runs
  // inside it over the local socket, and `--rm` plus the teardown means it
  // never outlives the run. A fixed password here would be a credential
  // literal in the repository for no security benefit.
  const started = docker([
    "run", "--rm", "-d",
    "--name", container,
    "-e", "POSTGRES_HOST_AUTH_METHOD=trust",
    IMAGE,
  ]);
  if (started.status !== 0) {
    throw new DatabaseError(`Could not start container:\n${started.stderr}`);
  }

  // Probe over TCP, not the socket. The image's entrypoint runs a temporary
  // server on the socket while it initialises the cluster, then stops it and
  // starts the real one — so a socket probe reports ready during init and the
  // first query can land in the restart gap ("no such file or directory").
  // The temporary server sets listen_addresses='', so TCP only answers once
  // the real server is up. Still no published port: this runs inside.
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const ready = docker([
      "exec", container,
      "pg_isready", "-h", "127.0.0.1", "-U", "postgres", "-q",
    ]);
    if (ready.status === 0) return;
    sleep(250);
  }
  throw new DatabaseError("PostgreSQL did not become ready in time.");
}

export function stopDatabase(container) {
  if (process.env.DATABASE_URL) return;
  docker(["rm", "-f", container], { stdio: "ignore" });
}
