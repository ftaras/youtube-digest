import { sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { csrf } from "hono/csrf";
import { z } from "zod";
import type { GoogleSignIn } from "../adapters/google-sign-in.js";
import type { Database } from "../db/client.js";
import {
  addToAllowlist,
  allowlistEmails,
  endAllSessions,
  findUser,
  isAdmin,
  isAllowed,
  removeFromAllowlist,
  signInUser,
  type User,
} from "./access.js";
import {
  AdminPage,
  AdminOnlyPage,
  HomePage,
  PrivatePage,
  SettingsPage,
  SignInPage,
} from "./pages.js";
import { clearSession, readSession, writeSession } from "./session.js";

export interface WebsiteOptions {
  db: Database;
  /** The commit SHA the image was built from (`APP_VERSION`). */
  version: string;
  /** The one Admin's email (`ADMIN_EMAIL`), always allowed in. */
  adminEmail: string;
  /** Signs the session cookie (`SESSION_SECRET`). */
  sessionSecret: string;
  googleSignIn: GoogleSignIn;
  /** The clock; tests move it. */
  now?: () => Date;
  /** How long `/health` waits for the database; the spec fixes it at 5 s. */
  healthTimeoutMs?: number;
}

type Env = { Variables: { user: User } };

/** The Website as a Hono app; tests send it requests without a port. */
export function createWebsite({
  db,
  version,
  adminEmail,
  sessionSecret,
  googleSignIn,
  now = () => new Date(),
  healthTimeoutMs = 5000,
}: WebsiteOptions) {
  const app = new Hono<Env>();

  // Forms are the only way to change anything; a POST from another site is
  // refused. The Telegram webhook, when it arrives, is checked by its secret.
  app.use(csrf({ origin: (origin, c) => origin === publicOrigin(c) }));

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

  app.get("/sign-in", (c) => c.html(<SignInPage version={version} />));

  app.get("/auth/google", (c) => {
    const state = randomBytes(16).toString("base64url");
    setCookie(c, stateCookie, state, {
      path: "/auth/google",
      httpOnly: true,
      secure: true,
      sameSite: "Lax",
      maxAge: 10 * 60,
    });
    return c.redirect(
      googleSignIn.signInUrl({ redirectUri: callbackUrl(c), state }),
    );
  });

  app.get("/auth/google/callback", async (c) => {
    const code = c.req.query("code");
    const state = c.req.query("state");
    const expectedState = getCookie(c, stateCookie);
    deleteCookie(c, stateCookie, { path: "/auth/google", secure: true });
    const didntFinish = () =>
      c.html(<SignInPage version={version} problem={signInDidntFinish} />, 400);
    // The state proves this browser started this sign-in, so nobody can slip
    // their own sign-in result into someone else's browser. Without a code,
    // the person cancelled or Google turned them away.
    if (state === undefined || state !== expectedState || code === undefined) {
      return didntFinish();
    }
    const result = await googleSignIn.finishSignIn({
      code,
      redirectUri: callbackUrl(c),
    });
    if (result.outcome !== "signed-in") {
      // Cloud Run's logs are private to the project; the reason holds no
      // secrets or personal data.
      console.error(`Sign-in failed: ${result.reason}`);
      return didntFinish();
    }
    // The Allowlist, and Users' emails, are kept in lowercase.
    const email = result.email.toLowerCase();
    // Only a verified email proves the person owns it.
    if (!result.emailVerified || !(await isAllowed(db, adminEmail, email))) {
      return c.html(
        <PrivatePage version={version} email={result.email} />,
        403,
      );
    }
    const user = await signInUser(db, {
      accountId: result.accountId,
      email,
    });
    await writeSession(
      c,
      sessionSecret,
      { userId: user.id, sessionNumber: user.sessionNumber },
      now(),
    );
    return c.redirect("/");
  });

  app.post("/sign-out", (c) => {
    clearSession(c);
    return c.redirect("/sign-in");
  });

  // Every page below needs a signed-in User.
  app.use(async (c, next) => {
    const session = await readSession(c, sessionSecret, now());
    const user = session && (await findUser(db, session.userId));
    // A cookie with an old session number was cancelled by "Sign out on all
    // devices".
    if (!user || user.sessionNumber !== session.sessionNumber) {
      clearSession(c);
      return c.redirect("/sign-in");
    }
    // No session table (ADR 0010): the Allowlist is checked on every request,
    // so taking someone off it blocks them at once.
    if (!(await isAllowed(db, adminEmail, user.email))) {
      clearSession(c);
      return c.html(<PrivatePage version={version} email={user.email} />, 403);
    }
    c.set("user", user);
    // Renewed on every use, so a session ends only after 30 idle days.
    await writeSession(c, sessionSecret, session, now());
    await next();
  });

  app.post("/sign-out/all-devices", async (c) => {
    await endAllSessions(db, c.var.user.id);
    clearSession(c);
    return c.redirect("/sign-in");
  });

  app.use("/admin/*", async (c, next) => {
    if (!isAdmin(adminEmail, c.var.user)) {
      return c.html(<AdminOnlyPage version={version} />, 403);
    }
    await next();
  });

  app.get("/admin", async (c) =>
    c.html(
      <AdminPage
        version={version}
        user={c.var.user}
        adminEmail={adminEmail.toLowerCase()}
        allowlist={await allowlistEmails(db, adminEmail)}
      />,
    ),
  );

  app.post("/admin/allowlist", async (c) => {
    const typed = await formField(c, "email");
    const email = typed.trim().toLowerCase();
    if (!z.email().safeParse(email).success) {
      return c.html(
        <AdminPage
          version={version}
          user={c.var.user}
          adminEmail={adminEmail.toLowerCase()}
          allowlist={await allowlistEmails(db, adminEmail)}
          problem={`“${typed}” isn't an email address.`}
        />,
        400,
      );
    }
    await addToAllowlist(db, email);
    return c.redirect("/admin");
  });

  app.post("/admin/allowlist/remove", async (c) => {
    const email = (await formField(c, "email")).trim().toLowerCase();
    await removeFromAllowlist(db, email);
    return c.redirect("/admin");
  });

  app.get("/settings", (c) =>
    c.html(
      <SettingsPage
        version={version}
        user={c.var.user}
        admin={isAdmin(adminEmail, c.var.user)}
      />,
    ),
  );

  app.get("/", (c) =>
    c.html(
      <HomePage
        version={version}
        user={c.var.user}
        admin={isAdmin(adminEmail, c.var.user)}
      />,
    ),
  );

  return app;
}

const signInDidntFinish = "Sign-in didn't finish. Please try again.";

/** A text field of the posted form; empty if it's missing. */
async function formField(c: Context, name: string): Promise<string> {
  const value = (await c.req.parseBody())[name];
  return typeof value === "string" ? value : "";
}

/** Holds the state sent to Google until it comes back. */
const stateCookie = "sign_in_state";

/** Where Google sends the browser back: registered by the setup wizard. */
function callbackUrl(c: Context): string {
  return `${publicOrigin(c)}/auth/google/callback`;
}

/**
 * The address people use to reach the Website. Cloud Run serves it over HTTPS
 * but passes plain HTTP requests on, naming the original scheme in
 * X-Forwarded-Proto.
 */
function publicOrigin(c: Context): string {
  const url = new URL(c.req.url);
  const scheme = c.req.header("x-forwarded-proto") ?? url.protocol.slice(0, -1);
  return `${scheme}://${url.host}`;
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
