import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test } from "vitest";
import { runScript } from "./test/run-script.js";

const version = "0123456789abcdef0123456789abcdef01234567";

let server: Server | undefined;

afterEach(async () => {
  const running = server;
  server = undefined;
  if (running) await new Promise((resolve) => running.close(resolve));
});

test("passes once /health reports the version", async () => {
  const url = await healthServer([
    { status: 200, body: { status: "ok", version } },
  ]);

  const result = await waitFor(url, 3);

  expect(result.exitCode).toBe(0);
});

test("asks again while /health isn't ready yet", async () => {
  const url = await healthServer([
    { status: 503, body: { status: "unavailable", version } },
    { status: 200, body: { status: "ok", version } },
  ]);

  const result = await waitFor(url, 3);

  expect(result.exitCode).toBe(0);
});

test("fails, saying what it got, while /health reports another version", async () => {
  const older = "fedcba9876543210fedcba9876543210fedcba98";
  const url = await healthServer([
    { status: 200, body: { status: "ok", version: older } },
  ]);

  const result = await waitFor(url, 2);

  expect(result.exitCode).not.toBe(0);
  expect(result.output).toContain(older);
  expect(result.output).toContain(`never reported version ${version}`);
});

/** Runs the script against `url`, asking up to `attempts` times without pausing. */
function waitFor(url: string, attempts: number) {
  return runScript("wait-for-version.sh", [
    url,
    version,
    String(attempts),
    "0",
  ]);
}

interface Answer {
  status: number;
  body: unknown;
}

/**
 * A stand-in for the Website: `/health` gives the answers in turn, then keeps
 * giving the last one. Resolves to its base URL.
 */
async function healthServer(answers: readonly Answer[]): Promise<string> {
  let next = 0;
  server = createServer((request, response) => {
    const answer = answers[Math.min(next++, answers.length - 1)];
    if (request.url !== "/health" || !answer) {
      response.writeHead(404).end();
      return;
    }
    response
      .writeHead(answer.status, { "content-type": "application/json" })
      .end(JSON.stringify(answer.body));
  });
  await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return `http://127.0.0.1:${String(port)}`;
}
