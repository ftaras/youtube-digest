// Records Google sign-in's responses for the test fakes (ticket #11).
//
// Run it yourself, because it needs a real sign-in in a browser:
//   node scripts/record-google-sign-in.ts
// It reads GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET from .env.setup (the
// setup wizard writes it), listens on http://localhost:8080, which the wizard
// registered as a redirect address, and walks you through two sign-ins. It
// writes scrubbed fixtures to src/test/fixtures/google/ and refuses to write
// one that still contains your account ID, email, the client ID or secret, a
// code or a token. Read them before committing all the same.
import { randomBytes } from "node:crypto";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";

const port = 8080;
const callbackPath = "/auth/google/callback";
const redirectUri = `http://localhost:${String(port)}${callbackPath}`;
const outputDir = "src/test/fixtures/google";
const recordedAt = new Date().toISOString().slice(0, 10);

const clientIdPlaceholder = "100000000000-example.apps.googleusercontent.com";
const scrubbedAccountId = "100000000000000000001";
const scrubbedEmail = "test.user@example.com";

interface Recorded {
  path: string;
  query: Record<string, string>;
}

const env = readEnvFile(".env.setup");
const clientId = required(env, "GOOGLE_CLIENT_ID");
const clientSecret = required(env, "GOOGLE_CLIENT_SECRET");
const secrets = new Set<string>([clientId, clientSecret]);

const callbacks: ((r: Recorded) => void)[] = [];
const server = createServer((request, response) => {
  const url = new URL(request.url ?? "/", redirectUri);
  if (url.pathname !== callbackPath) {
    response.writeHead(404).end();
    return;
  }
  response
    .writeHead(200, { "content-type": "text/plain; charset=utf-8" })
    .end("Recorded. Go back to the terminal.");
  callbacks.shift()?.(toRecorded(request));
});
await new Promise<void>((resolve) => server.listen(port, "localhost", resolve));

try {
  // 1. A sign-in you complete: the callback with a code, the token response,
  //    and the error Google gives when the same code is used a second time.
  const signIn = await waitForCallback(
    "1 of 2: open this address, choose your account and press Continue / Allow:",
    "select_account consent",
  );
  const code = signIn.query.code;
  if (code === undefined)
    throw new Error(`No code: ${JSON.stringify(signIn.query)}`);
  secrets.add(code);

  const ok = await exchange(code);
  const tokens = ok.body as Record<string, unknown>;
  for (const key of ["access_token", "id_token", "refresh_token"]) {
    const value = tokens[key];
    if (typeof value === "string") secrets.add(value);
  }
  const payload = decodeJwtPayload(String(tokens.id_token));
  for (const key of [
    "sub",
    "email",
    "at_hash",
    "name",
    "given_name",
    "family_name",
    "picture",
  ]) {
    const value = payload[key];
    if (typeof value === "string") secrets.add(value);
  }
  const reused = await exchange(code);

  // 2. A sign-in you cancel: the callback Google sends instead of a code.
  const cancelled = await waitForCallback(
    "2 of 2: open this address and this time press Cancel (or Back to safety):",
    "consent",
  );
  if (cancelled.query.code !== undefined) secrets.add(cancelled.query.code);

  mkdirSync(outputDir, { recursive: true });
  save("callback-ok.json", {
    note: "The request Google's sign-in sends the browser back with after a successful sign-in with scope `openid email profile`.",
    request: { method: "GET", url: callbackUrl(signIn) },
  });
  save("callback-access-denied.json", {
    note: "The request Google's sign-in sends the browser back with when the person cancels.",
    request: { method: "GET", url: callbackUrl(cancelled) },
  });
  save("token-ok.json", {
    note: "Exchanging a fresh code at the token endpoint. The id_token is a scrubbed JWT: its payload is real apart from the placeholders, its signature is `<SIGNATURE>`, so it can't pass a signature check.",
    request: tokenRequest(),
    response: { ...ok, body: scrubTokens(tokens) },
  });
  save("token-invalid-grant.json", {
    note: "Exchanging the same code a second time. Google answers the same to an expired or made-up code.",
    request: tokenRequest(),
    response: reused,
  });
  console.log(
    `\nWrote 4 fixtures to ${outputDir}/. Read them before committing.`,
  );
} finally {
  server.close();
}

async function waitForCallback(
  instructions: string,
  oauthPrompt: string,
): Promise<Recorded> {
  const state = randomBytes(16).toString("hex");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: oauthPrompt,
  }).toString();
  console.log(`\n${instructions}\n\n  ${url.toString()}\n`);
  const recorded = await new Promise<Recorded>((resolve) =>
    callbacks.push(resolve),
  );
  if (recorded.query.state !== state)
    throw new Error("The state came back different.");
  return recorded;
}

async function exchange(code: string) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  return {
    status: response.status,
    headers: { "content-type": response.headers.get("content-type") ?? "" },
    body: await response.json(),
  };
}

function tokenRequest() {
  return {
    method: "POST",
    url: "https://oauth2.googleapis.com/token",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: {
      code: "<CODE>",
      client_id: clientIdPlaceholder,
      client_secret: "<GOOGLE_CLIENT_SECRET>",
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    },
  };
}

function callbackUrl(recorded: Recorded): string {
  const query = { ...recorded.query };
  if (query.code !== undefined) query.code = "<CODE>";
  query.state = "<STATE>";
  return `${redirectUri}?${new URLSearchParams(query).toString()}`;
}

function scrubTokens(tokens: Record<string, unknown>) {
  const scrubbed: Record<string, unknown> = {
    ...tokens,
    access_token: "<ACCESS_TOKEN>",
  };
  if ("refresh_token" in tokens) scrubbed.refresh_token = "<REFRESH_TOKEN>";
  const [header] = String(tokens.id_token).split(".");
  const payload = decodeJwtPayload(String(tokens.id_token));
  const replacements: Record<string, unknown> = {
    azp: clientIdPlaceholder,
    aud: clientIdPlaceholder,
    sub: scrubbedAccountId,
    email: scrubbedEmail,
    at_hash: "<AT_HASH>",
    // The `profile` scope's claims, made up like the Telegram fixtures' names.
    name: "Test User",
    given_name: "Test",
    family_name: "User",
    picture: "https://lh3.googleusercontent.com/a/example-picture",
  };
  const kept = new Set(["iss", "email_verified", "iat", "exp"]);
  for (const key of Object.keys(payload)) {
    if (key in replacements) payload[key] = replacements[key];
    else if (!kept.has(key)) {
      console.warn(`Scrubbed an id_token claim nobody expected: ${key}`);
      payload[key] = "<SCRUBBED>";
    }
  }
  scrubbed.id_token = [
    header,
    base64url(JSON.stringify(payload)),
    "<SIGNATURE>",
  ].join(".");
  return scrubbed;
}

function save(name: string, fixture: Record<string, unknown>) {
  const text = `${JSON.stringify({ recordedAt, ...fixture }, null, 2)}\n`;
  for (const secret of secrets) {
    if (text.includes(secret))
      throw new Error(`${name} still contains a secret; nothing written.`);
  }
  writeFileSync(`${outputDir}/${name}`, text);
}

function decodeJwtPayload(jwt: string): Record<string, unknown> {
  const part = jwt.split(".")[1] ?? "";
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Record<
    string,
    unknown
  >;
}

function base64url(text: string): string {
  return Buffer.from(text, "utf8").toString("base64url");
}

function toRecorded(request: IncomingMessage): Recorded {
  const url = new URL(request.url ?? "/", redirectUri);
  return { path: url.pathname, query: Object.fromEntries(url.searchParams) };
}

/** Reads the KEY='value' lines the setup wizard writes. */
function readEnvFile(path: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const match = /^([A-Z_]+)='(.*)'$/.exec(line);
    if (match?.[1] !== undefined && match[2] !== undefined) {
      values[match[1]] = match[2].replaceAll("'\\''", "'");
    }
  }
  return values;
}

function required(values: Record<string, string>, key: string): string {
  const value = values[key];
  if (!value) throw new Error(`${key} is missing from .env.setup.`);
  return value;
}
