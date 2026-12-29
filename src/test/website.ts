import { readFileSync } from "node:fs";
import { inArray } from "drizzle-orm";
import type { Database } from "../db/client.js";
import { allowlist } from "../db/schema.js";
import { createWebsite } from "../website/app.js";
import { fakeGoogleSignIn, type Account } from "./fakes/google-sign-in.js";

export const version = "0123456789abcdef0123456789abcdef01234567";
export const adminEmail = "admin@example.com";
/** The email in the recorded sign-in. */
export const recordedEmail = "test.user@example.com";

/** The address tests reach the Website on, as on a developer's machine. */
const localOrigin = "http://localhost:8080";

/**
 * The Website as tests build it: test settings, the fake Google sign-in, and
 * a clock that only moves when a test moves it.
 */
export function testWebsite({
  db,
  healthTimeoutMs,
}: {
  db: Database;
  healthTimeoutMs?: number;
}) {
  const google = fakeGoogleSignIn();
  let now = new Date("2027-01-04T09:00:00Z");
  const app = createWebsite({
    db,
    version,
    adminEmail,
    sessionSecret: "test-session-secret",
    googleSignIn: google.adapter,
    now: () => now,
    ...(healthTimeoutMs !== undefined && { healthTimeoutMs }),
  });

  const site = {
    request: app.request,
    google,
    /** Moves the Website's clock forward. */
    advanceDays(days: number) {
      now = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
    },
    /** Puts emails on the Allowlist, as the Admin page would. */
    async allow(...emails: string[]) {
      await db.insert(allowlist).values(emails.map((email) => ({ email })));
    },
    /** Takes emails off the Allowlist, as the Admin page would. */
    async disallow(...emails: string[]) {
      await db.delete(allowlist).where(inArray(allowlist.email, emails));
    },
    /** A browser of its own, with its own cookies. */
    browser(origin = localOrigin) {
      return new Browser(app.request, google, origin);
    },
  };
  return site;
}

export type TestWebsite = ReturnType<typeof testWebsite>;

type Request = ReturnType<typeof createWebsite>["request"];

/**
 * Keeps cookies the way a browser does, except that it never drops one for
 * being old: it sends what a stolen copy would, so the Website's own checks
 * are what decide. Form posts carry the page's Origin, as browsers send it.
 */
export class Browser {
  readonly cookies = new Map<string, string>();

  constructor(
    private readonly send: Request,
    private readonly google: ReturnType<typeof fakeGoogleSignIn>,
    private readonly origin: string,
  ) {}

  async get(path: string): Promise<Response> {
    return this.request(path, { method: "GET" });
  }

  async post(path: string, form: Record<string, string> = {}) {
    return this.request(path, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: this.origin,
      },
      body: new URLSearchParams(form).toString(),
    });
  }

  /**
   * Goes through Google sign-in as `account` (the recorded account, with the
   * claims given changed) and returns the Website's answer to the callback.
   */
  async signIn(account: Account = {}): Promise<Response> {
    return this.returnFromGoogle(await this.startSignIn(), account);
  }

  /** Arrives back from Google, signed in as `account`, carrying `state`. */
  async returnFromGoogle(state: string, account: Account = {}) {
    this.google.willSignIn(account);
    return this.get(recordedCallback("callback-ok.json", state));
  }

  /** Goes to Google and cancels there. */
  async cancelSignIn(): Promise<Response> {
    const state = await this.startSignIn();
    return this.get(recordedCallback("callback-access-denied.json", state));
  }

  /** Starts sign-in and returns the state the Website sent to Google. */
  async startSignIn(): Promise<string> {
    const response = await this.get("/auth/google");
    const location = new URL(response.headers.get("location") ?? "");
    return location.searchParams.get("state") ?? "";
  }

  private async request(path: string, init: RequestInit): Promise<Response> {
    const headers = new Headers(init.headers);
    if (this.cookies.size > 0) {
      headers.set(
        "cookie",
        [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; "),
      );
    }
    if (this.origin.startsWith("https:")) {
      // What Cloud Run adds in front of the Website.
      headers.set("x-forwarded-proto", "https");
    }
    const url = new URL(path, this.origin.replace(/^https:/, "http:"));
    const response = await this.send(url.toString(), { ...init, headers });
    for (const line of response.headers.getSetCookie()) this.keep(line);
    return response;
  }

  private keep(setCookie: string) {
    const [pair = "", ...attributes] = setCookie.split(";");
    const name = pair.slice(0, pair.indexOf("="));
    const value = pair.slice(pair.indexOf("=") + 1);
    const deleted = attributes.some((a) => /^\s*max-age=0$/i.test(a));
    if (deleted) this.cookies.delete(name);
    else this.cookies.set(name, value);
  }
}

/** The recorded callback's path and query, with this sign-in's state. */
function recordedCallback(name: string, state: string): string {
  const fixture = JSON.parse(
    readFileSync(new URL(`fixtures/google/${name}`, import.meta.url), "utf8"),
  ) as { request: { url: string } };
  const url = new URL(fixture.request.url);
  url.searchParams.set("state", state);
  if (url.searchParams.has("code")) url.searchParams.set("code", "test-code");
  return url.pathname + url.search;
}

/** A page's text as a person reads it: no tags, entities decoded. */
export async function textOf(response: Response): Promise<string> {
  const entities: Record<string, string> = {
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&#39;": "'",
  };
  return (await response.text())
    .replace(/<[^>]*>/g, " ")
    .replace(/&(amp|lt|gt|quot|#39);/g, (entity) => entities[entity] ?? entity)
    .replace(/\s+/g, " ");
}
