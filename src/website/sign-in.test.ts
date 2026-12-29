import { eq } from "drizzle-orm";
import { expect } from "vitest";
import { users } from "../db/schema.js";
import { test } from "../test/database.js";
import {
  adminEmail,
  recordedEmail,
  testWebsite,
  textOf,
  version,
} from "../test/website.js";

test("someone signed out is sent to the sign-in page", async ({ db }) => {
  const website = testWebsite({ db });

  const response = await website.request("/");

  expect(response.status).toBe(302);
  expect(response.headers.get("location")).toBe("/sign-in");
});

test("the sign-in page offers Google sign-in and shows the app version", async ({
  db,
}) => {
  const website = testWebsite({ db });

  const response = await website.request("/sign-in");

  expect(response.status).toBe(200);
  const html = await response.text();
  expect(html).toContain('href="/auth/google"');
  expect(html).toContain("Sign in with Google");
  expect(html).toContain(version);
});

test("someone on the Allowlist signs in and lands on the home page", async ({
  db,
}) => {
  const site = testWebsite({ db });
  await site.allow(recordedEmail);
  const browser = site.browser();

  const signedIn = await browser.signIn();
  const home = await browser.get(signedIn.headers.get("location") ?? "");

  expect(signedIn.status).toBe(302);
  expect(home.status).toBe(200);
  expect(await textOf(home)).toContain(`Signed in as ${recordedEmail}`);
});

test('someone not on the Allowlist sees "This app is private" with their email, and stays out', async ({
  db,
}) => {
  const site = testWebsite({ db });
  const browser = site.browser();

  const signedIn = await browser.signIn({
    accountId: "200000000000000000002",
    email: "stranger@example.com",
  });
  const home = await browser.get("/");

  expect(signedIn.status).toBe(403);
  const html = await textOf(signedIn);
  expect(html).toContain("This app is private");
  expect(html).toContain("stranger@example.com");
  expect(home.headers.get("location")).toBe("/sign-in");
});

test("the Allowlist ignores the case of the email Google returns", async ({
  db,
}) => {
  const site = testWebsite({ db });
  await site.allow("mixed.case@example.com");
  const browser = site.browser();

  await browser.signIn({
    accountId: "300000000000000000003",
    email: "Mixed.Case@Example.com",
  });
  const home = await browser.get("/");

  expect(home.status).toBe(200);
  expect(await textOf(home)).toContain("Signed in as mixed.case@example.com");
});

test("an email Google hasn't verified doesn't count, even on the Allowlist", async ({
  db,
}) => {
  // The recorded token response with only `email_verified` changed.
  const site = testWebsite({ db });
  await site.allow("unverified@example.com");
  const browser = site.browser();

  const signedIn = await browser.signIn({
    accountId: "400000000000000000004",
    email: "unverified@example.com",
    emailVerified: false,
  });

  expect(signedIn.status).toBe(403);
  expect(await textOf(signedIn)).toContain("This app is private");
});

test("the Admin gets in with an empty Allowlist", async ({ db }) => {
  const site = testWebsite({ db });
  const browser = site.browser();

  await browser.signIn({
    accountId: "500000000000000000005",
    email: adminEmail.toUpperCase(),
  });
  const home = await browser.get("/");

  expect(home.status).toBe(200);
  expect(await textOf(home)).toContain(`Signed in as ${adminEmail}`);
});

test("a User whose Google email changes stays the same User", async ({
  db,
}) => {
  const site = testWebsite({ db });
  await site.allow("old.address@example.com", "new.address@example.com");
  const accountId = "600000000000000000006";

  await site.browser().signIn({ accountId, email: "old.address@example.com" });
  await site.browser().signIn({ accountId, email: "new.address@example.com" });

  const rows = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.googleAccountId, accountId));
  expect(rows).toEqual([{ email: "new.address@example.com" }]);
});

test("a sign-in result carrying another browser's state is refused", async ({
  db,
}) => {
  const site = testWebsite({ db });
  await site.allow("victim@example.com");
  const attacker = site.browser();
  const victim = site.browser();
  const attackersState = await attacker.startSignIn();

  const signedIn = await victim.returnFromGoogle(attackersState, {
    accountId: "700000000000000000007",
    email: "victim@example.com",
  });
  const home = await victim.get("/");

  expect(signedIn.status).toBe(400);
  expect(await textOf(signedIn)).toContain("Sign-in didn't finish");
  expect(home.headers.get("location")).toBe("/sign-in");
});

test("cancelling at Google comes back to the sign-in page saying so", async ({
  db,
}) => {
  const site = testWebsite({ db });

  const response = await site.browser().cancelSignIn();

  expect(response.status).toBe(400);
  expect(await textOf(response)).toContain("Sign-in didn't finish");
});

test("a code Google refuses comes back to the sign-in page saying so", async ({
  db,
}) => {
  const site = testWebsite({ db });
  const browser = site.browser();
  const state = await browser.startSignIn();
  site.google.willRefuseTheCode();

  const response = await browser.get(
    `/auth/google/callback?state=${state}&code=used-code`,
  );

  expect(response.status).toBe(400);
  expect(await textOf(response)).toContain("Sign-in didn't finish");
});

test("behind Cloud Run, Google is given the Website's HTTPS address to come back to", async ({
  db,
}) => {
  const site = testWebsite({ db });
  await site.allow("cloud.run@example.com");
  const browser = site.browser("https://digest-example.europe-west1.run.app");
  const expected =
    "https://digest-example.europe-west1.run.app/auth/google/callback";

  const start = await browser.get("/auth/google");
  const state =
    new URL(start.headers.get("location") ?? "").searchParams.get("state") ??
    "";
  await browser.returnFromGoogle(state, {
    accountId: "800000000000000000008",
    email: "cloud.run@example.com",
  });

  const sentToGoogle = new URL(start.headers.get("location") ?? "");
  expect(sentToGoogle.searchParams.get("redirect_uri")).toBe(expected);
  expect(site.google.tokenRequests.at(-1)?.redirect_uri).toBe(expected);
});
