import { raw } from "hono/html";
import type { Child } from "hono/jsx";
import type { User } from "./access.js";

/**
 * Every page's frame: the title, the content and the app version, after the
 * doctype that keeps browsers out of quirks mode.
 */
export function Layout({
  title,
  version,
  children,
}: {
  title: string;
  version: string;
  children: Child;
}) {
  return (
    <>
      {raw("<!DOCTYPE html>")}
      <html lang="en">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>{`${title} · YouTube Digest`}</title>
        </head>
        <body>
          <main>{children}</main>
          <footer>
            <small>Version {version}</small>
          </footer>
        </body>
      </html>
    </>
  );
}

export function SignInPage({
  version,
  problem,
}: {
  version: string;
  /** Why the last sign-in didn't work, if it didn't. */
  problem?: string;
}) {
  return (
    <Layout title="Sign in" version={version}>
      <h1>YouTube Digest</h1>
      {problem && <p role="alert">{problem}</p>}
      <p>
        <a href="/auth/google">Sign in with Google</a>
      </p>
    </Layout>
  );
}

/** Links between the pages of a signed-in User. */
function Nav({ user, admin }: { user: User; admin: boolean }) {
  return (
    <nav>
      <a href="/">Videos</a> · <a href="/settings">Settings</a>
      {admin && (
        <>
          {" "}
          · <a href="/admin">Admin</a>
        </>
      )}{" "}
      · Signed in as {user.email}
    </nav>
  );
}

export function HomePage({
  version,
  user,
  admin,
}: {
  version: string;
  user: User;
  admin: boolean;
}) {
  return (
    <Layout title="Videos" version={version}>
      <Nav user={user} admin={admin} />
      <h1>Videos</h1>
      <p>Videos from your Channels will appear here.</p>
    </Layout>
  );
}

/** For someone signed in with Google whose email isn't allowed in. */
export function PrivatePage({
  version,
  email,
}: {
  version: string;
  email: string;
}) {
  return (
    <Layout title="This app is private" version={version}>
      <h1>This app is private</h1>
      <p>
        You signed in as {email}, which isn't on the list of people allowed in.
      </p>
      <p>
        <a href="/auth/google">Sign in with another Google account</a>
      </p>
    </Layout>
  );
}

export function AdminPage({
  version,
  user,
  adminEmail,
  allowlist,
  problem,
}: {
  version: string;
  user: User;
  adminEmail: string;
  allowlist: readonly string[];
  /** Why the last change wasn't made, if it wasn't. */
  problem?: string;
}) {
  return (
    <Layout title="Admin" version={version}>
      <Nav user={user} admin />
      <h1>Admin</h1>
      <h2>Allowlist</h2>
      <p>People with these emails can sign in.</p>
      {problem && <p role="alert">{problem}</p>}
      <form method="post" action="/admin/allowlist">
        <label>
          Email <input type="email" name="email" required />
        </label>{" "}
        <button type="submit">Add</button>
      </form>
      <ul>
        <li>
          {adminEmail} <em>Admin, always allowed</em>
        </li>
        {allowlist.map((email) => (
          <li>
            {email}{" "}
            <form method="post" action="/admin/allowlist/remove">
              <input type="hidden" name="email" value={email} />
              <button type="submit">Remove</button>
            </form>
          </li>
        ))}
      </ul>
    </Layout>
  );
}

/** For a User who isn't the Admin, on an Admin page. */
export function AdminOnlyPage({ version }: { version: string }) {
  return (
    <Layout title="Admin only" version={version}>
      <h1>Admin only</h1>
      <p>Only the Admin can open this page.</p>
      <p>
        <a href="/">Back to your Videos</a>
      </p>
    </Layout>
  );
}

export function SettingsPage({
  version,
  user,
  admin,
}: {
  version: string;
  user: User;
  admin: boolean;
}) {
  return (
    <Layout title="Settings" version={version}>
      <Nav user={user} admin={admin} />
      <h1>Settings</h1>
      <h2>Signing out</h2>
      <form method="post" action="/sign-out">
        <button type="submit">Sign out</button>
      </form>
      <p>Signs you out in this browser only.</p>
      <form method="post" action="/sign-out/all-devices">
        <button type="submit">Sign out on all devices</button>
      </form>
      <p>
        Signs you out everywhere you're signed in, for example on a phone you've
        lost.
      </p>
    </Layout>
  );
}
