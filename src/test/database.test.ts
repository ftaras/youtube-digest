import { sql } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { expect } from "vitest";
import { migrationsFolder } from "../db/migrate.js";
import { copyTemplateDatabase, test } from "./database.js";

test("a test file's database has every migration applied", async ({ db }) => {
  const applied = await db.execute<{ hash: string }>(
    sql`select hash from drizzle.__drizzle_migrations order by id`,
  );

  expect(applied.rows.map((row) => row.hash)).toEqual(
    readMigrationFiles({ migrationsFolder }).map((migration) => migration.hash),
  );
});

test("databases copied from the template don't see each other's writes", async () => {
  const first = await copyTemplateDatabase();
  const second = await copyTemplateDatabase();
  try {
    await first.db.execute(sql`create table marker (id integer)`);

    const tableIn = async (copy: typeof first) =>
      (
        await copy.db.execute<{ name: string | null }>(
          sql`select to_regclass('public.marker')::text as name`,
        )
      ).rows;
    expect(await tableIn(first)).toEqual([{ name: "marker" }]);
    expect(await tableIn(second)).toEqual([{ name: null }]);
  } finally {
    await first.drop();
    await second.drop();
  }
});
