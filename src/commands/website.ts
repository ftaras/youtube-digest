// The Website's start command, and the image's default command.
import { serve } from "@hono/node-server";
import { googleSignIn } from "../adapters/google-sign-in.js";
import { openDatabase } from "../db/client.js";
import { loadSettingsOrExit } from "../settings.js";
import { createWebsite } from "../website/app.js";

const settings = loadSettingsOrExit("website", process.env);
const db = openDatabase(settings.DATABASE_URL);
const website = createWebsite({
  db,
  version: settings.APP_VERSION,
  adminEmail: settings.ADMIN_EMAIL,
  sessionSecret: settings.SESSION_SECRET,
  googleSignIn: googleSignIn({
    clientId: settings.GOOGLE_CLIENT_ID,
    clientSecret: settings.GOOGLE_CLIENT_SECRET,
  }),
});

const server = serve({ fetch: website.fetch, port: settings.PORT }, (info) => {
  console.log(
    `Website ${settings.APP_VERSION} listening on port ${String(info.port)}`,
  );
});

// Cloud Run and `docker stop` send SIGTERM; Ctrl+C sends SIGINT. As PID 1 in
// a container, Node ignores both unless handled, so the container would stop
// only when killed.
const shutDown = () => {
  server.close(() => {
    void db.$client.end();
  });
};
process.once("SIGTERM", shutDown);
process.once("SIGINT", shutDown);
