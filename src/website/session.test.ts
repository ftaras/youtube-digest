import { expect } from "vitest";
import { test } from "../test/database.js";
import {
  newAccount,
  testWebsite,
  textOf,
  type Browser,
} from "../test/website.js";

test("the session cookie is HttpOnly, Secure, SameSite=Lax and lasts 30 days", async ({
  db,
}) => {
  const site = testWebsite({ db });
  await site.allow("cookie.flags@example.com");

  const signedIn = await site
    .browser()
    .signIn(newAccount("cookie.flags@example.com"));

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
  const browser = await site.signedInBrowser("session.user1@example.com");

  site.advanceDays(31);
  const response = await browser.get("/");

  expect(response.status).toBe(302);
  expect(response.headers.get("location")).toBe("/sign-in");
});

test("using the app renews the session for another 30 days", async ({ db }) => {
  const site = testWebsite({ db });
  const browser = await site.signedInBrowser("session.user2@example.com");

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
  const browser = await site.signedInBrowser("removed@example.com");

  await site.disallow("removed@example.com");
  const response = await browser.get("/");

  expect(response.status).toBe(403);
  expect(await textOf(response)).toContain("This app is private");
});

test('"Sign out on all devices" ends the session in every browser', async ({
  db,
}) => {
  const site = testWebsite({ db });
  await site.allow("two.devices@example.com");
  const account = newAccount("two.devices@example.com");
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
  const browser = await site.signedInBrowser("session.user3@example.com");

  const signedOut = await browser.post("/sign-out");
  const response = await browser.get("/");

  expect(signedOut.headers.get("location")).toBe("/sign-in");
  expect(response.headers.get("location")).toBe("/sign-in");
});

test("a session cookie changed by hand is refused", async ({ db }) => {
  const site = testWebsite({ db });
  const victim = await site.signedInBrowser("victim@example.com");
  const attacker = await site.signedInBrowser("attacker@example.com");
  const victimsUserId = sessionValue(victim).split(".")[0] ?? "";
  const [, ...attackersRest] = sessionValue(attacker).split(".");

  // The victim's User ID, with the rest of the attacker's own cookie.
  attacker.cookies.set(
    "session",
    encodeURIComponent([victimsUserId, ...attackersRest].join(".")),
  );
  const response = await attacker.get("/");

  expect(response.headers.get("location")).toBe("/sign-in");
});

function sessionValue(browser: Browser): string {
  return decodeURIComponent(browser.cookies.get("session") ?? "");
}
