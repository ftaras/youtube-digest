import { afterAll, beforeAll, expect, test } from "vitest";
import { Registry } from "./test/registry.js";
import { runScript } from "./test/run-script.js";

// A real registry stands in for both Google's registry and ghcr.io.
let registry: Registry;

beforeAll(async () => {
  registry = await Registry.start();
}, 120_000);

afterAll(async () => {
  await registry.stop();
});

const first = "1111111111111111111111111111111111111111";
const second = "2222222222222222222222222222222222222222";

test(
  "moves production from one commit's image to the next in both registries",
  { timeout: 120_000 },
  async () => {
    const env = {
      AR_IMAGE: `${registry.host}/google/app`,
      GHCR_IMAGE: `${registry.host}/github/app`,
    };
    const images: Record<string, string> = {};
    for (const repository of ["google/app", "github/app"]) {
      await registry.pushImage(repository, first);
      images[repository] = await registry.pushImage(repository, second);
    }

    const moved = await runScript("move-production-tags.sh", [first], { env });
    const movedAgain = await runScript("move-production-tags.sh", [second], {
      env,
    });

    expect(moved.exitCode, moved.output).toBe(0);
    expect(movedAgain.exitCode, movedAgain.output).toBe(0);
    expect(await registry.digestOf("google/app", "production")).toBe(
      images["google/app"],
    );
    expect(await registry.digestOf("github/app", "production")).toBe(
      images["github/app"],
    );
  },
);
