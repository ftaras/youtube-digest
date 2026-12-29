import { expect } from "vitest";
import { test } from "../test/database.js";
import { adminEmail, newAccount, testWebsite } from "../test/website.js";

test("every page starts with <!DOCTYPE html>", async ({ db }) => {
  const site = testWebsite({ db });
  const admin = site.browser();
  await admin.signIn(newAccount(adminEmail));
  const user = await site.signedInBrowser("doctype.user@example.com");
  const stranger = site.browser();

  const pages = [
    await site.browser().get("/sign-in"),
    await site.browser().cancelSignIn(),
    await stranger.signIn(newAccount("doctype.stranger@example.com")),
    await user.get("/"),
    await user.get("/settings"),
    await user.get("/admin"),
    await admin.get("/admin"),
  ];

  for (const page of pages) {
    expect(await page.text()).toMatch(/^<!DOCTYPE html>/);
  }
});
