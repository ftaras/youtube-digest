import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema.js";

export type Database = ReturnType<typeof openDatabase>;

/** Opens a connection pool; close it with `db.$client.end()`. */
export function openDatabase(url: string) {
  const pool = new pg.Pool({ connectionString: url });
  // An idle connection the server closes (Neon does when it scales to zero)
  // is reported here; without a listener it would crash the process. The
  // pool has already dropped it, so the next query just opens a new one.
  // The error text is left out because public workflow logs must stay safe;
  // once the safe logger exists (#13), this line goes through it.
  pool.on("error", () => {
    console.error("Database: dropped an idle connection the server closed");
  });
  return drizzle({ client: pool, schema, casing: "snake_case" });
}
