import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema.js";

export type Database = ReturnType<typeof openDatabase>;

/** Opens a connection pool; close it with `db.$client.end()`. */
export function openDatabase(url: string) {
  return drizzle({ client: new pg.Pool({ connectionString: url }), schema });
}
