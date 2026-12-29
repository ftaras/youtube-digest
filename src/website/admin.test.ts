import { expect } from "vitest";
import { test } from "../test/database.js";
import {
  adminEmail,
  testWebsite,
  textOf,
  type TestWebsite,
} from "../test/website.js";

async function signedInAdmin(site: TestWebsite) {
  const browser = site.browser();
  await browser.signIn({
    accountId: "120000000000000000001",
    email: adminEmail,
  });
  return browser;
}

test("the Admin sees the Allowlist, with their own email locked on it", async ({
  db,
}) => {
  const site = testWebsite({ db });
  await site.allow("listed@example.com");
  const admin = await signedInAdmin(site);

  const response = await admin.get("/admin");

  expect(response.status).toBe(200);
  const html = await response.clone().text();
  const text = await textOf(response);
  expect(text).toContain(`${adminEmail} Admin, always allowed`);
  expect(text).toContain("listed@example.com Remove");
  expect(html).not.toContain(`value="${adminEmail}"`);
});

test("nobody but the Admin can open the Admin page or change the Allowlist", async ({
  db,
}) => {
  const site = testWebsite({ db });
  await site.allow("not.admin@example.com");
  const browser = site.browser();
  await browser.signIn({
    accountId: "120000000000000000002",
    email: "not.admin@example.com",
  });

  const page = await browser.get("/admin");
  const added = await browser.post("/admin/allowlist", {
    email: "sneaked.in@example.com",
  });
  const removed = await browser.post("/admin/allowlist/remove", {
    email: "not.admin@example.com",
  });
  const stillIn = await browser.get("/");

  expect(page.status).toBe(403);
  expect(added.status).toBe(403);
  expect(removed.status).toBe(403);
  expect(stillIn.status).toBe(200);
});

test("the Admin adds an email, and that person can sign in", async ({ db }) => {
  const site = testWebsite({ db });
  const admin = await signedInAdmin(site);

  const added = await admin.post("/admin/allowlist", {
    email: "  New.Person@Example.com ",
  });
  const page = await admin.get(added.headers.get("location") ?? "");
  const newcomer = site.browser();
  await newcomer.signIn({
    accountId: "120000000000000000003",
    email: "new.person@example.com",
  });
  const home = await newcomer.get("/");

  expect(await textOf(page)).toContain("new.person@example.com Remove");
  expect(home.status).toBe(200);
});

test("the Admin is told when what they typed isn't an email, and nothing is added", async ({
  db,
}) => {
  const site = testWebsite({ db });
  const admin = await signedInAdmin(site);

  const response = await admin.post("/admin/allowlist", {
    email: "not an email",
  });

  expect(response.status).toBe(400);
  const text = await textOf(response);
  expect(text).toContain("“not an email” isn't an email address");
  expect(text).not.toContain("not an email Remove");
});

test("the Admin removes an email, and that person is blocked on their next request", async ({
  db,
}) => {
  const site = testWebsite({ db });
  await site.allow("leaving@example.com");
  const leaving = site.browser();
  await leaving.signIn({
    accountId: "120000000000000000004",
    email: "leaving@example.com",
  });
  const admin = await signedInAdmin(site);

  const removed = await admin.post("/admin/allowlist/remove", {
    email: "leaving@example.com",
  });
  const page = await admin.get(removed.headers.get("location") ?? "");
  const blocked = await leaving.get("/");

  expect(await textOf(page)).not.toContain("leaving@example.com");
  expect(blocked.status).toBe(403);
});
