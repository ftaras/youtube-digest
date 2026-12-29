import { readFileSync } from "node:fs";
import type { Database } from "../db/client.js";
import { addToAllowlist, removeFromAllowlist } from "../website/access.js";
import { createWebsite } from "../website/app.js";
import {
  fakeGoogleSignIn,
  type ClaimChanges,
  type FakeGoogleSignIn,
} from "./fakes/google-sign-in.js";

export const version = "0123456789abcdef0123456789abcdef01234567";
export const adminEmail = "admin@example.com";
/** The email in the recorded sign-in. */
export const recordedEmail = "test.user@example.com";

/** The address tests reach the Website on, as on a developer's machine. */
const localOrigin = "http://localhost:8080";

let accounts = 0;

/**
 * A Google account of its own for `email`: the recorded token's claims with
 * `sub` and `email` changed. The account IDs never repeat within a test file,
 * whose tests share one database.
 */
export function newAccount(email: string): ClaimChanges {
  accounts += 1;
  return { accountId: `9${String(accounts).padStart(20, "0")}`, email };
}

/**
 * The Website as tests build it: test settings, the fake Google sign-in, and
 * a clock that only moves when a test moves it.
 */
export function testWebsite({
  db,
  healthTimeoutMs,
  adminEmailSetting = adminEmail,
}: {
  db: Database;
  healthTimeoutMs?: number;
  /** `ADMIN_EMAIL` as it is set; `adminEmail` by default. */
  adminEmailSetting?: string;
}) {
  const google = fakeGoogleSignIn();
  let now = new Date("2027-01-04T09:00:00Z");
  const app = createWebsite({
    db,
    version,
    adminEmail: adminEmailSetting,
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
    /** Puts lowercase emails on the Allowlist, as the Admin page does. */
    async allow(...emails: string[]) {
      for (const email of emails) await addToAllowlist(db, email);
    },
    /** Takes emails off the Allowlist, as the Admin page does. */
    async disallow(...emails: string[]) {
      for (const email of emails) await removeFromAllowlist(db, email);
    },
    /** A browser of its own, with its own cookies. */
    browser(origin = localOrigin) {
      return new Browser(app.request, google, origin);
    },
    /** A browser signed in as a new account for `email`, put on the Allowlist. */
    async signedInBrowser(email: string) {
      await site.allow(email);
      const browser = site.browser();
      await browser.signIn(newAccount(email));
      return browser;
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
    private readonly google: FakeGoogleSignIn,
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
   * Goes through Google sign-in and returns the Website's answer to the
   * callback. Google answers with the recorded token, with only the claims in
   * `changes` changed: no changes means the recorded account.
   */
  async signIn(changes: ClaimChanges = {}): Promise<Response> {
    const { state } = await this.startSignIn();
    return this.returnFromGoogle(state, changes);
  }

  /**
   * Comes back from Google with the recorded callback, carrying `state`. With
   * `changes`, Google's token has those claims changed; without, the fake
   * answers as it was last told to.
   */
  async returnFromGoogle(state: string, changes?: ClaimChanges) {
    if (changes) this.google.willSignIn(changes);
    return this.get(recordedCallback("callback-ok.json", state));
  }

  /** Goes to Google and cancels there. */
  async cancelSignIn(): Promise<Response> {
    const { state } = await this.startSignIn();
    return this.get(recordedCallback("callback-access-denied.json", state));
  }

  /** Starts sign-in: where the Website sent the browser, and the state in it. */
  async startSignIn(): Promise<{ sentTo: URL; state: string }> {
    const response = await this.get("/auth/google");
    const sentTo = new URL(response.headers.get("location") ?? "");
    return { sentTo, state: sentTo.searchParams.get("state") ?? "" };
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

/**
 * The recorded callback's path and query, with this sign-in's state. The
 * recorded code is a placeholder, so it becomes `test-code`; the fake takes
 * any code.
 */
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
