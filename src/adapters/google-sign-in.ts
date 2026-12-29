import { z } from "zod";

/** Who signed in, or why we can't tell. */
export type SignInResult =
  | {
      outcome: "signed-in";
      /** Google's account ID (`sub`), which never changes. */
      accountId: string;
      email: string;
      emailVerified: boolean;
    }
  | { outcome: "failed"; reason: string };

/** Google sign-in (OpenID Connect), the adapter tests fake. */
export interface GoogleSignIn {
  /** Where to send the browser to sign in with Google. */
  signInUrl(options: { redirectUri: string; state: string }): string;
  /** Asks Google who signed in, given the code it sent the browser back with. */
  finishSignIn(options: {
    code: string;
    redirectUri: string;
  }): Promise<SignInResult>;
}

const tokenEndpoint = "https://oauth2.googleapis.com/token";
const issuers = ["https://accounts.google.com", "accounts.google.com"];

const tokenResponse = z.object({ id_token: z.string() });
const errorResponse = z.object({ error: z.string() });
const idTokenClaims = z.object({
  iss: z.string(),
  aud: z.string(),
  sub: z.string(),
  email: z.string(),
  email_verified: z.boolean(),
});

export function googleSignIn({
  clientId,
  clientSecret,
  fetch = globalThis.fetch,
}: {
  clientId: string;
  clientSecret: string;
  fetch?: typeof globalThis.fetch;
}): GoogleSignIn {
  return {
    signInUrl({ redirectUri, state }) {
      const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      url.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: "openid email profile",
        state,
        prompt: "select_account",
      }).toString();
      return url.toString();
    },

    async finishSignIn({ code, redirectUri }) {
      let response: Response;
      try {
        response = await fetch(tokenEndpoint, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            code,
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: redirectUri,
            grant_type: "authorization_code",
          }),
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        return { outcome: "failed", reason: "Google didn't answer" };
      }
      const body: unknown = await response.json().catch(() => undefined);
      if (!response.ok) {
        const error = errorResponse.safeParse(body);
        return {
          outcome: "failed",
          reason: error.success
            ? `Google refused the code: ${error.data.error}`
            : `Google answered ${String(response.status)}`,
        };
      }
      const tokens = tokenResponse.safeParse(body);
      const claims = tokens.success
        ? idTokenClaims.safeParse(decodePayload(tokens.data.id_token))
        : undefined;
      if (!claims?.success) {
        return { outcome: "failed", reason: "Google's answer has no ID token" };
      }
      // The token came straight from Google's token endpoint over TLS, so,
      // as OpenID Connect allows, its signature isn't checked; who it was
      // issued by and for still is.
      const { iss, aud, sub, email, email_verified } = claims.data;
      if (!issuers.includes(iss) || aud !== clientId) {
        return { outcome: "failed", reason: "The ID token isn't for this app" };
      }
      return {
        outcome: "signed-in",
        accountId: sub,
        email,
        emailVerified: email_verified,
      };
    },
  };
}

function decodePayload(jwt: string): unknown {
  try {
    const payload = jwt.split(".")[1] ?? "";
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return undefined;
  }
}
