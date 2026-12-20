import { PostgreSqlContainer } from "@testcontainers/postgresql";
import type { TestProject } from "vitest/node";
import { migrateDatabase } from "../db/migrate.js";
import { runStatement, withDatabase } from "./postgres.js";

declare module "vitest" {
  export interface ProvidedContext {
    postgres: { serverUrl: string; templateDatabase: string };
  }
}

const templateDatabase = "migrated_template";

/**
 * Starts one throwaway Postgres for the whole test run and migrates a template
 * database once; each test file then works on its own copy (see database.ts).
 */
export default async function setup(project: TestProject) {
  const container = await new PostgreSqlContainer("postgres:17-alpine")
    // Durability is pointless in a throwaway database, and costs time.
    .withCommand([
      "postgres",
      "-c",
      "fsync=off",
      "-c",
      "synchronous_commit=off",
    ])
    .start();
  const serverUrl = container.getConnectionUri();

  await runStatement(serverUrl, `CREATE DATABASE "${templateDatabase}"`);
  await migrateDatabase(withDatabase(serverUrl, templateDatabase));

  project.provide("postgres", { serverUrl, templateDatabase });
  return async () => {
    await container.stop();
  };
}
