import { expect } from "vitest";
import { test } from "../test/database.js";
import { testWebsite } from "../test/website.js";

// Cloud Run serves the Website over HTTPS but passes it plain HTTP requests,
// saying the original scheme in X-Forwarded-Proto.
const behindCloudRun = {
  url: "http://digest-example.europe-west1.run.app/sign-out",
  headers: { "x-forwarded-proto": "https" },
};

function formPost(origin: string) {
  return {
    method: "POST",
    headers: {
      ...behindCloudRun.headers,
      "content-type": "application/x-www-form-urlencoded",
      origin,
    },
    body: "",
  };
}

test("a form posted from another site is refused", async ({ db }) => {
  const website = testWebsite({ db });

  const response = await website.request(
    behindCloudRun.url,
    formPost("https://evil.example"),
  );

  expect(response.status).toBe(403);
});

test("a form posted from the Website's own HTTPS address is accepted behind Cloud Run", async ({
  db,
}) => {
  const website = testWebsite({ db });

  const response = await website.request(
    behindCloudRun.url,
    formPost("https://digest-example.europe-west1.run.app"),
  );

  expect(response.status).toBe(302);
});
