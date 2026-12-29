// The database schema, as Drizzle tables. `npm run db:generate` turns changes
// here into a new migration in `migrations/`. Migrations only add (ADR 0005).
import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/** People who have signed in while allowed; kept when they leave the Allowlist. */
export const users = pgTable("users", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  /** Google's account ID (`sub`): the identity, which never changes. */
  googleAccountId: text().notNull().unique("users_google_account_id_unique"),
  /** The verified email Google returned at the last sign-in, lowercase. */
  email: text().notNull(),
  /** Session cookies carry it; adding 1 cancels them all (ADR 0010). */
  sessionNumber: integer().notNull().default(0),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/** Emails the Admin has allowed to sign in, lowercase. */
export const allowlist = pgTable("allowlist", {
  email: text().primaryKey(),
  addedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
