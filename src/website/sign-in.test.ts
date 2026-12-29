import { expect } from "vitest";
import { test } from "../test/database.js";
import {
  adminEmail,
  newAccount,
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

  const signedIn = await browser.signIn(newAccount("stranger@example.com"));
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

  await browser.signIn(newAccount("Mixed.Case@Example.com"));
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
    ...newAccount("unverified@example.com"),
    emailVerified: false,
  });

  expect(signedIn.status).toBe(403);
  expect(await textOf(signedIn)).toContain("This app is private");
});

test("the Admin gets in with an empty Allowlist", async ({ db }) => {
  const site = testWebsite({ db });
  const browser = site.browser();

  await browser.signIn(newAccount(adminEmail.toUpperCase()));
  const home = await browser.get("/");

  expect(home.status).toBe(200);
  expect(await textOf(home)).toContain(`Signed in as ${adminEmail}`);
});

test("a User whose Google email changes stays the same User", async ({
  db,
}) => {
  const site = testWebsite({ db });
  await site.allow("old.address@example.com", "new.address@example.com");
  const before = newAccount("old.address@example.com");
  const after = { ...before, email: "new.address@example.com" };
  const oldBrowser = site.browser();
  const newBrowser = site.browser();
  await oldBrowser.signIn(before);
  await newBrowser.signIn(after);

  // Only one User's sessions end everywhere at once.
  await newBrowser.post("/sign-out/all-devices");
  const inOldBrowser = await oldBrowser.get("/");

  expect(inOldBrowser.headers.get("location")).toBe("/sign-in");
});

test("a sign-in result carrying another browser's state is refused", async ({
  db,
}) => {
  const site = testWebsite({ db });
  await site.allow("victim@example.com");
  const attacker = site.browser();
  const victim = site.browser();
  const { state: attackersState } = await attacker.startSignIn();

  const signedIn = await victim.returnFromGoogle(
    attackersState,
    newAccount("victim@example.com"),
  );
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
  const { state } = await browser.startSignIn();
  site.google.willRefuseTheCode();

  const response = await browser.returnFromGoogle(state);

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

  const { sentTo, state } = await browser.startSignIn();
  await browser.returnFromGoogle(state, newAccount("cloud.run@example.com"));

  expect(sentTo.searchParams.get("redirect_uri")).toBe(expected);
  expect(site.google.tokenRequests.at(-1)?.redirect_uri).toBe(expected);
});

test("ADMIN_EMAIL matches however it is typed in the settings", async ({
  db,
}) => {
  const site = testWebsite({ db, adminEmailSetting: " Boss@Example.com " });
  const browser = site.browser();

  await browser.signIn(newAccount("boss@example.com"));
  const admin = await browser.get("/admin");

  expect(admin.status).toBe(200);
});
