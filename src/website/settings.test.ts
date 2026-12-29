import { expect } from "vitest";
import { test } from "../test/database.js";
import { testWebsite, version } from "../test/website.js";

test('the Settings page has "Sign out" and "Sign out on all devices", and the app version', async ({
  db,
}) => {
  const site = testWebsite({ db });
  await site.allow("settings.user@example.com");
  const browser = site.browser();
  await browser.signIn({
    accountId: "130000000000000000001",
    email: "settings.user@example.com",
  });

  const response = await browser.get("/settings");

  expect(response.status).toBe(200);
  const html = await response.text();
  expect(html).toMatch(
    /<form method="post" action="\/sign-out">.*Sign out<\/button>/s,
  );
  expect(html).toMatch(
    /<form method="post" action="\/sign-out\/all-devices">.*Sign out on all devices<\/button>/s,
  );
  expect(html).toContain(version);
});
