import { asc, eq, sql } from "drizzle-orm";
import type { Database } from "../db/client.js";
import { allowlist, users } from "../db/schema.js";

export type User = typeof users.$inferSelect;

/** How emails are kept on the Allowlist and on Users: trimmed, lowercase. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Records a sign-in by an allowed person: the User with this Google account,
 * created on their first sign-in, with the email Google returned this time.
 */
export async function signInUser(
  db: Database,
  { accountId, email }: { accountId: string; email: string },
): Promise<User> {
  const [user] = await db
    .insert(users)
    .values({ googleAccountId: accountId, email })
    .onConflictDoUpdate({ target: users.googleAccountId, set: { email } })
    .returning();
  if (!user) throw new Error("The User row wasn't returned");
  return user;
}

export async function findUser(
  db: Database,
  id: number,
): Promise<User | undefined> {
  const [user] = await db.select().from(users).where(eq(users.id, id));
  return user;
}

/**
 * Whether this email may use the app: the Admin's always may, even with an
 * empty Allowlist, so setting up needs no database edits. Both emails are
 * normalized.
 */
export async function isAllowed(
  db: Database,
  adminEmail: string,
  email: string,
): Promise<boolean> {
  if (email === adminEmail) return true;
  const rows = await db
    .select()
    .from(allowlist)
    .where(eq(allowlist.email, email));
  return rows.length > 0;
}

/** Cancels every session cookie the User has, in every browser (ADR 0010). */
export async function endAllSessions(db: Database, userId: number) {
  await db
    .update(users)
    .set({ sessionNumber: sql`${users.sessionNumber} + 1` })
    .where(eq(users.id, userId));
}

export function isAdmin(adminEmail: string, user: User): boolean {
  return user.email === adminEmail;
}

/** The Allowlist's emails, A to Z, without the Admin's, which is always allowed. */
export async function allowlistEmails(
  db: Database,
  adminEmail: string,
): Promise<string[]> {
  const rows = await db
    .select({ email: allowlist.email })
    .from(allowlist)
    .orderBy(asc(allowlist.email));
  return rows.map((row) => row.email).filter((email) => email !== adminEmail);
}

/** Puts a normalized email on the Allowlist; adding it twice changes nothing. */
export async function addToAllowlist(db: Database, email: string) {
  await db.insert(allowlist).values({ email }).onConflictDoNothing();
}

/**
 * Takes an email off the Allowlist. The person's User, Subscriptions and
 * Telegram connection stay, so adding them back restores everything.
 */
export async function removeFromAllowlist(db: Database, email: string) {
  await db.delete(allowlist).where(eq(allowlist.email, email));
}
