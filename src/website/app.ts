import { sql } from "drizzle-orm";
import { Hono } from "hono";
import type { Database } from "../db/client.js";

export interface WebsiteOptions {
  db: Database;
  /** The commit SHA the image was built from (`APP_VERSION`). */
  version: string;
  /** How long `/health` waits for the database; the spec fixes it at 5 s. */
  healthTimeoutMs?: number;
}

/** The Website as a Hono app; tests send it requests without a port. */
export function createWebsite({
  db,
  version,
  healthTimeoutMs = 5000,
}: WebsiteOptions) {
  const app = new Hono();

  app.get("/health", async (c) => {
    const answered = await withTimeout(
      db.execute(sql`select 1`).then(
        () => true,
        () => false,
      ),
      healthTimeoutMs,
      false,
    );
    return answered
      ? c.json({ status: "ok", version })
      : c.json({ status: "unavailable", version }, 503);
  });

  return app;
}

/** `promise`'s value, or `fallback` if it hasn't settled within `ms`. */
async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  fallback: T,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => {
      resolve(fallback);
    }, ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
