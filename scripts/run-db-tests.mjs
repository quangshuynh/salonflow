// Runs the SQL suites in supabase/tests against a real PostgreSQL.
//
// The point of these tests is the database boundary itself — RLS policies,
// constraints, and the functions strangers may call — so they are never run
// against a mock. Two modes:
//
//   npm run test:db                   throwaway Docker container, torn down after
//   DATABASE_URL=... npm run test:db  an existing database, via local psql
//
// Order is: the test-only Supabase shim, then every migration in filename
// order (with upgrade fixtures in between), then every *_test.sql. Query
// output is discarded; assertions report themselves through NOTICE on stderr,
// and a failure aborts psql with ON_ERROR_STOP so the exit code is meaningful.

import {
  DatabaseError,
  migrationFiles,
  runFiles,
  shimFiles,
  startDatabase,
  stopDatabase,
  suiteFiles,
} from "./lib/test-database.mjs";

const CONTAINER = "salonflow-db-test";

try {
  startDatabase(CONTAINER);
  try {
    runFiles(CONTAINER, [
      ...shimFiles(),
      ...migrationFiles({ upgradeFixtures: true }),
      ...suiteFiles(),
    ]);
    console.error("\nAll database suites passed.\n");
  } finally {
    stopDatabase(CONTAINER);
  }
} catch (error) {
  console.error(
    `\n${error instanceof DatabaseError ? error.message : (error?.stack ?? error)}\n`
  );
  process.exitCode = 1;
}
