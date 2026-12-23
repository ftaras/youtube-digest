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
  const result = await check(ours(newer), older);

  expect(result.exitCode).not.toBe(0);
  expect(result.output).toContain(newer);
  expect(result.output).toContain(older);
});

test("lets a newer commit through", async () => {
  const result = await check(ours(older), newer);

  expect(result.exitCode).toBe(0);
});

test("lets the commit in production through again, to refresh its settings", async () => {
  const result = await check(ours(newer), newer);

  expect(result.exitCode).toBe(0);
});

test("stops when it can't find production's commit in the history", async () => {
  const unknown = "0123456789abcdef0123456789abcdef01234567";

  const result = await check(ours(unknown), newer);

  expect(result.exitCode).not.toBe(0);
  expect(result.output).toContain(unknown);
});

// The image the setup wizard starts the Cloud Run service with, as Cloud Run
// reported it in the first deploy (run 51428938707).
const placeholder = "us-docker.pkg.dev/cloudrun/container/hello";
const placeholderDigest =
  "sha256:44bfcbb0d45a7e7354093bf16c66c8c3bc955151b5c7c6f52e1c19f008c4c8f6";

test("lets the first deploy replace Google's placeholder, pinned by digest", async () => {
  const result = await check(
    { sha: "", image: `${placeholder}@${placeholderDigest}` },
    older,
  );

  expect(result.exitCode).toBe(0);
});

test("lets the first deploy replace Google's placeholder, named plainly", async () => {
  const result = await check({ sha: "", image: placeholder }, older);

  expect(result.exitCode).toBe(0);
});

test("stops when production's revision has no commit label", async () => {
  const image = `${registry}:${newer}`;

  const result = await check({ sha: "", image }, older);

  expect(result.exitCode).not.toBe(0);
  expect(result.output).toContain(image);
});

test("stops on the placeholder with any other tag", async () => {
  const image = `${placeholder}:latest`;

  const result = await check({ sha: "", image }, older);

  expect(result.exitCode).not.toBe(0);
  expect(result.output).toContain(image);
});

interface Live {
  /** The revision's `commit-sha` label; empty when it has none. */
  sha: string;
  image: string;
}

/**
 * A revision one of our deploys started: labelled with its commit, and its
 * image reported pinned by digest, as Cloud Run may report it.
 */
function ours(sha: string): Live {
  return { sha, image: `${registry}@sha256:${"ab".repeat(32)}` };
}

function check(live: Live, sha: string) {
  return runScript("check-not-backwards.sh", [live.sha, live.image, sha], {
    cwd: repo,
  });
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
