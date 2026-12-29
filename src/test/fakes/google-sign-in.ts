import { readFileSync } from "node:fs";
import { googleSignIn } from "../../adapters/google-sign-in.js";

/** The client ID the recordings were scrubbed to. */
export const fakeClientId = "100000000000-example.apps.googleusercontent.com";

interface Recording {
  response: { status: number; headers: Record<string, string>; body: unknown };
}

function recording(name: string): Recording {
  const url = new URL(`../fixtures/google/${name}`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as Recording;
}

/** The claims a test changes in the recorded ID token; the rest stay. */
export interface ClaimChanges {
  accountId?: string;
  email?: string;
  emailVerified?: boolean;
  /** The client the token was issued for. */
  audience?: string;
}

type Next =
  | { kind: "account"; changes: ClaimChanges }
  | { kind: "refuse-code" }
  | { kind: "unreachable" };

/**
 * The real Google sign-in adapter, with `fetch` answering from the recorded
 * responses in `fixtures/google/`. By default the next sign-in is the
 * recorded account; a test can change its claims or replay the recorded
 * refusal instead.
 */
export function fakeGoogleSignIn() {
  let next: Next = { kind: "account", changes: {} };
  const tokenRequests: Record<string, string>[] = [];

  // Only the token endpoint is ever fetched, with a form body.
  const fetch: typeof globalThis.fetch = (_url, init) => {
    const body = init?.body;
    if (!(body instanceof URLSearchParams)) {
      return Promise.reject(new TypeError("Expected a form body"));
    }
    tokenRequests.push(Object.fromEntries(body));
    switch (next.kind) {
      case "unreachable":
        return Promise.reject(new TypeError("fetch failed"));
      case "refuse-code":
        return Promise.resolve(replay(recording("token-invalid-grant.json")));
      case "account":
        return Promise.resolve(
          replay(withClaims(recording("token-ok.json"), next.changes)),
        );
    }
  };

  return {
    adapter: googleSignIn({
      clientId: fakeClientId,
      clientSecret: "test-client-secret",
      fetch,
    }),
    /** The form bodies sent to the token endpoint, in order. */
    tokenRequests,
    /** The next sign-in returns the recorded token with these claims changed. */
    willSignIn(changes: ClaimChanges) {
      next = { kind: "account", changes };
    },
    /** The next code is refused, as Google refuses a used or expired one. */
    willRefuseTheCode() {
      next = { kind: "refuse-code" };
    },
    /** The next request to Google fails before an answer arrives. */
    willBeUnreachable() {
      next = { kind: "unreachable" };
    },
  };
}

export type FakeGoogleSignIn = ReturnType<typeof fakeGoogleSignIn>;

function replay({ response }: Recording): Response {
  return new Response(JSON.stringify(response.body), {
    status: response.status,
    headers: response.headers,
  });
}

/** The recorded token response with only the given claims changed. */
function withClaims(recorded: Recording, changes: ClaimChanges): Recording {
  const body = recorded.response.body as Record<string, unknown>;
  const [header, payload, signature] = String(body.id_token).split(".");
  const claims = JSON.parse(
    Buffer.from(payload ?? "", "base64url").toString("utf8"),
  ) as Record<string, unknown>;
  if (changes.accountId !== undefined) claims.sub = changes.accountId;
  if (changes.email !== undefined) claims.email = changes.email;
  if (changes.emailVerified !== undefined) {
    claims.email_verified = changes.emailVerified;
  }
  if (changes.audience !== undefined) claims.aud = changes.audience;
  const changed = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return {
    response: {
      ...recorded.response,
      body: { ...body, id_token: [header, changed, signature].join(".") },
    },
  };
}
