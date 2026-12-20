import { randomUUID } from "node:crypto";
import { inject, test as baseTest } from "vitest";
import { openDatabase, type Database } from "../db/client.js";
import { runStatement, withDatabase } from "./postgres.js";

/**
 * A fresh database copied from the migrated template, so it starts with every
 * migration applied and no rows. Copying takes a fraction of a second.
 */
export async function copyTemplateDatabase(): Promise<{
  db: Database;
  drop: () => Promise<void>;
}> {
  const { serverUrl, templateDatabase } = inject("postgres");
  const name = `test_${randomUUID().replaceAll("-", "")}`;
  await runStatement(
    serverUrl,
    `CREATE DATABASE "${name}" TEMPLATE "${templateDatabase}"`,
  );
  const db = openDatabase(withDatabase(serverUrl, name));
  return {
    db,
    drop: async () => {
      await db.$client.end();
      await runStatement(serverUrl, `DROP DATABASE "${name}" WITH (FORCE)`);
    },
  };
}

/**
 * `test` with a `db` fixture: the test file's own copy of the template,
 * created on first use and shared by the tests in that file.
 */
export const test = baseTest.extend(
  "db",
  { scope: "file" },
  // eslint-disable-next-line no-empty-pattern -- Vitest reads a fixture's dependencies from this pattern.
  async ({}, { onCleanup }) => {
    const copy = await copyTemplateDatabase();
    onCleanup(copy.drop);
    return copy.db;
  },
);
