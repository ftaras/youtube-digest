import { afterAll, beforeAll, expect, test } from "vitest";
import { Registry } from "./test/registry.js";
import { runScript } from "./test/run-script.js";

// Two real registries, so the copy goes from one registry to another, as from
// ghcr.io to Google's.
let google: Registry;
let github: Registry;

beforeAll(async () => {
  [google, github] = await Promise.all([Registry.start(), Registry.start()]);
}, 120_000);

afterAll(async () => {
  await Promise.all([google.stop(), github.stop()]);
});

const sha = "1111111111111111111111111111111111111111";

test(
  "copies the image from ghcr.io when Google's registry no longer has it",
  { timeout: 120_000 },
  async () => {
    const digest = await github.pushImage("owner/app", sha);

    const result = await copy(sha);

    expect(result.exitCode, result.output).toBe(0);
    expect(await google.digestOf("project/app", sha)).toBe(digest);
  },
);

test(
  "leaves Google's registry as it is when it still has the image",
  { timeout: 120_000 },
  async () => {
    const commit = "2222222222222222222222222222222222222222";
    // Different content in each registry tells which one the result came
    // from; the real two are the same image.
    const kept = await google.pushImage("project/app", commit, "Google's");
    await github.pushImage("owner/app", commit, "ghcr.io's");

    const result = await copy(commit);

    expect(result.exitCode, result.output).toBe(0);
    expect(await google.digestOf("project/app", commit)).toBe(kept);
    expect(result.output).toContain("already has");
  },
);

test(
  "stops when ghcr.io doesn't have the image either",
  { timeout: 120_000 },
  async () => {
    const commit = "3333333333333333333333333333333333333333";

    const result = await copy(commit);

    expect(result.exitCode).not.toBe(0);
    expect(result.output).toContain(
      `Couldn't copy the image for ${commit} to Google's registry`,
    );
  },
);

function copy(commit: string) {
  return runScript("copy-image-if-missing.sh", [commit], {
    env: {
      AR_IMAGE: `${google.host}/project/app`,
      GHCR_IMAGE: `${github.host}/owner/app`,
    },
  });
}
