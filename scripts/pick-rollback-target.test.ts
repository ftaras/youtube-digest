import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { runScript } from "./test/run-script.js";

// main's history: c1 ← c2 ← c3 ← c4 ← c5. Every commit but c2 deployed
// successfully, in order; then a rollback took production from c5 to c4,
// which records no deploy. So production runs c4, and the newest successful
// deploy is c5.
let repo: string;
let c1: string;
let c2: string;
let c3: string;
let c4: string;
let c5: string;
let deploys: string[];

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), "pick-rollback-target-"));
  git("init", "--quiet");
  c1 = commit("c1");
  c2 = commit("c2");
  c3 = commit("c3");
  c4 = commit("c4");
  c5 = commit("c5");
  deploys = [c5, c4, c3, c1];
});

afterAll(() => {
  rmSync(repo, { recursive: true, force: true });
});

test("picks the newest successful deploy older than production's commit", async () => {
  const result = await pick(c4, deploys);

  expect(result.exitCode, result.output).toBe(0);
  expect(result.stdout).toBe(`${c3}\n`);
});

test("stops when no successful deploy is older than production's commit", async () => {
  const result = await pick(c1, deploys);

  expect(result.exitCode).not.toBe(0);
  expect(result.stdout).toBe("");
  expect(result.output).toContain(`No successful deploy is older than ${c1}`);
});

test("stops when it can't find production's commit in the history", async () => {
  const unknown = "0123456789abcdef0123456789abcdef01234567";

  const result = await pick(unknown, deploys);

  expect(result.exitCode).not.toBe(0);
  expect(result.stdout).toBe("");
  expect(result.output).toContain(
    `Production runs ${unknown}, which isn't in this checkout's history`,
  );
});

test("stops when production's revision has no commit label", async () => {
  const result = await pick("", deploys);

  expect(result.exitCode).not.toBe(0);
  expect(result.stdout).toBe("");
  expect(result.output).toContain("no commit-sha label");
});

test("takes a chosen older successful deploy, given by a short SHA", async () => {
  const result = await pick(c4, deploys, c1.slice(0, 7));

  expect(result.exitCode, result.output).toBe(0);
  expect(result.stdout).toBe(`${c1}\n`);
});

test("stops on a chosen SHA that isn't in the history", async () => {
  const result = await pick(c4, deploys, "0123456");

  expect(result.exitCode).not.toBe(0);
  expect(result.stdout).toBe("");
  expect(result.output).toContain(
    "0123456 isn't a commit in this checkout's history",
  );
});

test("stops on a chosen SHA newer than production's commit", async () => {
  const result = await pick(c4, deploys, c5);

  expect(result.exitCode).not.toBe(0);
  expect(result.stdout).toBe("");
  expect(result.output).toContain(
    `${c5} isn't older than ${c4}, which production runs`,
  );
});

test("stops on the commit production already runs", async () => {
  const result = await pick(c4, deploys, c4);

  expect(result.exitCode).not.toBe(0);
  expect(result.stdout).toBe("");
  expect(result.output).toContain(
    `${c4} isn't older than ${c4}, which production runs`,
  );
});

test("stops on a chosen older SHA that never deployed successfully", async () => {
  const result = await pick(c4, deploys, c2);

  expect(result.exitCode).not.toBe(0);
  expect(result.stdout).toBe("");
  expect(result.output).toContain(`${c2} never deployed successfully`);
});

function pick(live: string, successful: string[], requested?: string) {
  return runScript(
    "pick-rollback-target.sh",
    requested === undefined ? [live] : [live, requested],
    { cwd: repo, input: successful.map((sha) => `${sha}\n`).join("") },
  );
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
