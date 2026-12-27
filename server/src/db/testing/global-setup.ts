import type { TestProject } from "vitest/node";
import { prepareTestDatabase } from "./prepare-test-database";

/**
 * Runs once before all test files (vitest globalSetup). Uses the URL vitest.config.ts
 * already picked and checked (resolveTestDatabaseUrl), passed through `provide`.
 */
export default async function setup(project: TestProject) {
  await prepareTestDatabase(project.getProvidedContext().testDatabaseUrl);
}
