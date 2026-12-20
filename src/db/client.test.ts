import { sql } from "drizzle-orm";
import { expect, vi } from "vitest";
import { test } from "../test/database.js";

test("a connection the database closes doesn't crash the process, and the next query works", async ({
  db,
}) => {
  const pool = db.$client;
  const survivor = await pool.connect();
  const victim = await pool.connect();
  const { rows } = await victim.query<{ pid: number }>(
    "select pg_backend_pid() as pid",
  );
  victim.release();

  // What Neon does to idle connections when it scales to zero.
  await survivor.query("select pg_terminate_backend($1)", [rows[0]?.pid]);
  survivor.release();
  await vi.waitFor(() => {
    expect(pool.totalCount).toBe(1);
  });

  const answer = await db.execute<{ ok: number }>(sql`select 1 as ok`);
  expect(answer.rows).toEqual([{ ok: 1 }]);
});
