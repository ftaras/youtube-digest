import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { openDatabase } from "./client.js";

export const migrationsFolder = fileURLToPath(
  new URL("../../migrations", import.meta.url),
);

/** Applies every migration not yet applied to the database at `url`. */
export async function migrateDatabase(url: string): Promise<void> {
  const db = openDatabase(url);
  try {
    await migrate(db, { migrationsFolder });
  } finally {
    await db.$client.end();
  }
}
