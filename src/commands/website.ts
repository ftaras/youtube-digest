// The Website's start command, and the image's default command.
import { serve } from "@hono/node-server";
import { openDatabase } from "../db/client.js";
import { loadSettings } from "../settings.js";
import { createWebsite } from "../website/app.js";

const settings = loadSettings("website", process.env);
const db = openDatabase(settings.DATABASE_URL);
const website = createWebsite({ db, version: settings.APP_VERSION });

const server = serve({ fetch: website.fetch, port: settings.PORT }, (info) => {
  console.log(
    `Website ${settings.APP_VERSION} listening on port ${String(info.port)}`,
  );
});

// Cloud Run and `docker stop` send SIGTERM. As PID 1 in a container, Node
// would otherwise ignore it and be killed only after the grace period.
process.once("SIGTERM", () => {
  server.close(() => {
    void db.$client.end();
  });
});
