import type { TestProject } from "vitest/node";

import {
  migrationFiles,
  runFiles,
  shimFiles,
  startDatabase,
  stopDatabase,
} from "../../scripts/lib/test-database.mjs";

const CONTAINER = "salonflow-integration-test";

export default function setup(project: TestProject) {
  startDatabase(CONTAINER);
  try {
    runFiles(CONTAINER, [...shimFiles(), ...migrationFiles()], { quiet: true });
  } catch (error) {
    stopDatabase(CONTAINER);
    throw error;
  }
  project.provide("databaseContainer", CONTAINER);
  return () => stopDatabase(CONTAINER);
}

declare module "vitest" {
  export interface ProvidedContext {
    databaseContainer: string;
  }
}
