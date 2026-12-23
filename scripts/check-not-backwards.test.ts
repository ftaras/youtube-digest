import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { runScript } from "./test/run-script.js";

const registry = "europe-west1-docker.pkg.dev/project/youtube-digest/app";

let repo: string;
let older: string;
let newer: string;

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), "check-not-backwards-"));
  git("init", "--quiet");
  older = commit("first");
  newer = commit("second");
});

afterAll(() => {
  rmSync(repo, { recursive: true, force: true });
});

test("stops when production already runs a newer commit", async () => {
  const result = await check(`${registry}:${newer}`, older);

  expect(result.exitCode).not.toBe(0);
  expect(result.output).toContain(newer);
  expect(result.output).toContain(older);
});

test("lets a newer commit through", async () => {
  const result = await check(`${registry}:${older}`, newer);

  expect(result.exitCode).toBe(0);
});

test("lets the commit in production through again, to refresh its settings", async () => {
  const result = await check(`${registry}:${newer}`, newer);

  expect(result.exitCode).toBe(0);
});

test("lets the first deploy replace Google's placeholder", async () => {
  // The image the setup wizard starts the Cloud Run service with.
  const result = await check(
    "us-docker.pkg.dev/cloudrun/container/hello",
    older,
  );

  expect(result.exitCode).toBe(0);
});

test("stops when production runs an image pinned by digest", async () => {
  const image = `${registry}@sha256:${"ab".repeat(32)}`;

  const result = await check(image, newer);

  expect(result.exitCode).not.toBe(0);
  expect(result.output).toContain(image);
});

test("stops when production runs an image without a commit SHA tag", async () => {
  const image = `${registry}:latest`;

  const result = await check(image, newer);

  expect(result.exitCode).not.toBe(0);
  expect(result.output).toContain(image);
});

test("stops when it can't find production's commit in the history", async () => {
  const unknown = "0123456789abcdef0123456789abcdef01234567";

  const result = await check(`${registry}:${unknown}`, newer);

  expect(result.exitCode).not.toBe(0);
  expect(result.output).toContain(unknown);
});

function check(liveImage: string, sha: string) {
  return runScript("check-not-backwards.sh", [liveImage, sha], { cwd: repo });
}

function commit(message: string): string {
  git("commit", "--quiet", "--allow-empty", "--message", message);
  return git("rev-parse", "HEAD");
}

function git(...args: string[]): string {
  return execFileSync(
    "git",
    ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args],
    { cwd: repo, encoding: "utf8" },
  ).trim();
}
