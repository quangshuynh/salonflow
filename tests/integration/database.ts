import { spawn } from "node:child_process";

import { inject } from "vitest";

import { psqlCommand } from "../../scripts/lib/test-database.mjs";

export type SqlResult = { ok: true; output: string } | { ok: false; error: string };

/** Runs SQL in its own session — its own connection, its own transactions. */
export function trySql(statements: string): Promise<SqlResult> {
  const { command, args } = psqlCommand(inject("databaseContainer"), ["-q", "-A", "-t"]);
  return new Promise((resolve, reject) => {
    const child = spawn(command, args);
    let output = "";
    let error = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (error += chunk));
    child.on("error", reject);
    child.on("close", (code) =>
      resolve(code === 0 ? { ok: true, output: output.trim() } : { ok: false, error })
    );
    child.stdin.end(statements);
  });
}

export async function sql(statements: string): Promise<string> {
  const result = await trySql(statements);
  if (!result.ok) throw new Error(result.error);
  return result.output;
}

export async function sqlJson<T>(query: string): Promise<T> {
  return JSON.parse(await sql(query)) as T;
}

/** Waits until some other session has got as far as taking this lock. */
export async function holding(key: number): Promise<void> {
  await sql(`
    do $$
    begin
      for i in 1..500 loop
        exit when exists (
          select 1 from pg_locks where locktype = 'advisory' and granted and objid = ${key});
        perform pg_sleep(0.02);
      end loop;
    end
    $$;
  `);
}

/** An arbitrary key nothing else in the schema locks. */
const GATE = 7_770_001;

/**
 * Runs every session's statements at the same moment.
 *
 * Starting psql takes far longer than a booking does, so sessions that are
 * merely launched together run one after another and prove nothing. Here each
 * one connects and queues on a lock; once all of them are waiting, the lock
 * is released and they are let through together.
 */
export async function simultaneously(sessions: string[]): Promise<SqlResult[]> {
  const gate = sql(`
    select pg_advisory_lock(${GATE});
    do $$
    declare
      waiting integer := 0;
      attempts integer := 0;
    begin
      while waiting < ${sessions.length} loop
        attempts := attempts + 1;
        if attempts > 1500 then raise exception 'sessions never arrived'; end if;
        perform pg_sleep(0.02);
        perform pg_stat_clear_snapshot();
        select count(*) into waiting from pg_locks
          where locktype = 'advisory' and not granted and objid = ${GATE};
      end loop;
    end
    $$;
  `);
  // Give the gatekeeper time to take the lock before anyone queues behind it.
  await holding(GATE);
  const results = await Promise.all(
    sessions.map((statements) =>
      trySql(`do $$ begin perform pg_advisory_lock_shared(${GATE}); end $$;\n${statements}`)
    )
  );
  await gate;
  return results;
}
