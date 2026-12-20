import {
  createServer,
  type AddressInfo,
  type Server,
  type Socket,
} from "node:net";
import { expect } from "vitest";
import { openDatabase } from "../db/client.js";
import { test } from "../test/database.js";
import { createWebsite } from "./app.js";

const version = "0123456789abcdef0123456789abcdef01234567";

test("/health answers 200 with the version when the database answers", async ({
  db,
}) => {
  const website = createWebsite({ db, version });

  const response = await website.request("/health");

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok", version });
});

test("/health answers 503 when the database refuses the connection", async () => {
  const db = databaseOnPort(await closedPort());
  try {
    const website = createWebsite({ db, version });

    const response = await website.request("/health");

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable", version });
  } finally {
    await db.$client.end();
  }
});

test("/health answers 503 when the database doesn't answer in time", async () => {
  const silent = await silentServer();
  const db = databaseOnPort(silent.port);
  try {
    const website = createWebsite({ db, version, healthTimeoutMs: 200 });

    const response = await website.request("/health");

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable", version });
  } finally {
    // The pool waits for its pending connection, so drop that first.
    await silent.close();
    await db.$client.end();
  }
});

/** A database client for a server on this machine's `port`. */
function databaseOnPort(port: number) {
  return openDatabase(`postgres://app:secret@127.0.0.1:${String(port)}/app`);
}

/**
 * A stand-in for a database that has stopped answering: it accepts
 * connections and never sends a byte back.
 */
async function silentServer() {
  const sockets = new Set<Socket>();
  const server = createServer((socket) => {
    sockets.add(socket);
  });
  const port = await listenOnFreePort(server);
  return {
    port,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await closeServer(server);
    },
  };
}

/** A local port nothing listens on, so connecting to it is refused at once. */
async function closedPort(): Promise<number> {
  const server = createServer();
  const port = await listenOnFreePort(server);
  await closeServer(server);
  return port;
}

async function listenOnFreePort(server: Server): Promise<number> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return (server.address() as AddressInfo).port;
}

async function closeServer(server: Server): Promise<void> {
  await new Promise((resolve) => server.close(resolve));
}
