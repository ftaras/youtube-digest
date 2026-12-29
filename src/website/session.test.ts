import { expect } from "vitest";
import { test } from "../test/database.js";
import {
  testWebsite,
  textOf,
  type Browser,
  type TestWebsite,
} from "../test/website.js";

let accounts = 0;

/** A browser signed in as a new allowed person of its own. */
async function signedInBrowser(site: TestWebsite) {
  accounts += 1;
  const email = `session.user${String(accounts)}@example.com`;
  await site.allow(email);
  const browser = site.browser();
  const signedIn = await browser.signIn({
    accountId: `9000000000000000000${String(accounts).padStart(2, "0")}`,
    email,
  });
  return { browser, email, signedIn };
}

test("the session cookie is HttpOnly, Secure, SameSite=Lax and lasts 30 days", async ({
  db,
}) => {
  const site = testWebsite({ db });

  const { signedIn } = await signedInBrowser(site);

  const cookie = signedIn.headers
    .getSetCookie()
    .find((line) => line.startsWith("session="));
  expect(cookie).toContain("HttpOnly");
  expect(cookie).toContain("Secure");
  expect(cookie).toContain("SameSite=Lax");
  expect(cookie).toContain(`Max-Age=${String(30 * 24 * 60 * 60)}`);
});

test("a session cookie past its expiry date is refused, even if the browser still sends it", async ({
  db,
}) => {
  const site = testWebsite({ db });
  const { browser } = await signedInBrowser(site);

  site.advanceDays(31);
  const response = await browser.get("/");

  expect(response.status).toBe(302);
  expect(response.headers.get("location")).toBe("/sign-in");
});

test("using the app renews the session for another 30 days", async ({ db }) => {
  const site = testWebsite({ db });
  const { browser } = await signedInBrowser(site);

  site.advanceDays(20);
  await browser.get("/");
  site.advanceDays(25);
  const response = await browser.get("/");

  expect(response.status).toBe(200);
});

test("someone taken off the Allowlist is blocked on their next request", async ({
  db,
}) => {
  const site = testWebsite({ db });
  const { browser, email } = await signedInBrowser(site);

  await site.disallow(email);
  const response = await browser.get("/");

  expect(response.status).toBe(403);
  expect(await textOf(response)).toContain("This app is private");
});

test('"Sign out on all devices" ends the session in every browser', async ({
  db,
}) => {
  const site = testWebsite({ db });
  await site.allow("two.devices@example.com");
  const account = {
    accountId: "910000000000000000001",
    email: "two.devices@example.com",
  };
  const laptop = site.browser();
  const phone = site.browser();
  await laptop.signIn(account);
  await phone.signIn(account);

  const signedOut = await laptop.post("/sign-out/all-devices");
  const onLaptop = await laptop.get("/");
  const onPhone = await phone.get("/");

  expect(signedOut.headers.get("location")).toBe("/sign-in");
  expect(onLaptop.headers.get("location")).toBe("/sign-in");
  expect(onPhone.headers.get("location")).toBe("/sign-in");
});

test('"Sign out" ends the session in this browser', async ({ db }) => {
  const site = testWebsite({ db });
  const { browser } = await signedInBrowser(site);

  const signedOut = await browser.post("/sign-out");
  const response = await browser.get("/");

  expect(signedOut.headers.get("location")).toBe("/sign-in");
  expect(response.headers.get("location")).toBe("/sign-in");
});

test("a session cookie changed by hand is refused", async ({ db }) => {
  const site = testWebsite({ db });
  const victim = await signedInBrowser(site);
  const attacker = await signedInBrowser(site);
  const victimsUserId = sessionValue(victim.browser).split(".")[0] ?? "";
  const [, ...attackersRest] = sessionValue(attacker.browser).split(".");

  // The victim's User ID, with the rest of the attacker's own cookie.
  attacker.browser.cookies.set(
    "session",
    encodeURIComponent([victimsUserId, ...attackersRest].join(".")),
  );
  const response = await attacker.browser.get("/");

  expect(response.headers.get("location")).toBe("/sign-in");
});

function sessionValue(browser: Browser): string {
  return decodeURIComponent(browser.cookies.get("session") ?? "");
}
