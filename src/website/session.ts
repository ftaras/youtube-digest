import type { Context } from "hono";
import { deleteCookie, getSignedCookie, setSignedCookie } from "hono/cookie";

// ADR 0010: the session is a signed cookie, not a table row. Its value holds
// the User, their session number and the expiry date, so the server can
// refuse a copy the browser would have dropped.

const cookieName = "session";
const sessionDays = 30;
const sessionMs = sessionDays * 24 * 60 * 60 * 1000;

export interface Session {
  userId: number;
  sessionNumber: number;
}

/** The session the request's cookie carries, if it's genuine and current. */
export async function readSession(
  c: Context,
  secret: string,
  now: Date,
): Promise<Session | undefined> {
  const value = await getSignedCookie(c, secret, cookieName);
  if (!value) return undefined;
  const [userId, sessionNumber, expiresAt] = value.split(".").map(Number);
  if (
    userId === undefined ||
    sessionNumber === undefined ||
    expiresAt === undefined ||
    !(expiresAt > now.getTime())
  ) {
    return undefined;
  }
  return { userId, sessionNumber };
}

/** Sets a session that lasts `sessionDays` from `now`. */
export async function writeSession(
  c: Context,
  secret: string,
  { userId, sessionNumber }: Session,
  now: Date,
): Promise<void> {
  const expiresAt = now.getTime() + sessionMs;
  const value = [userId, sessionNumber, expiresAt].map(String).join(".");
  await setSignedCookie(c, cookieName, value, secret, {
    path: "/",
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    maxAge: sessionMs / 1000,
  });
}

/** Deletes this browser's session cookie. */
export function clearSession(c: Context): void {
  deleteCookie(c, cookieName, { path: "/", secure: true });
}
