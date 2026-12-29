import { describe, expect, it } from "vitest";
import {
  fakeGoogleSignIn,
  fakeClientId,
} from "../test/fakes/google-sign-in.js";

const redirectUri = "http://localhost:8080/auth/google/callback";

describe("Google sign-in", () => {
  it("turns a code into the account that signed in", async () => {
    const google = fakeGoogleSignIn();

    const result = await google.adapter.finishSignIn({
      code: "the-code",
      redirectUri,
    });

    // The values in the recorded token response.
    expect(result).toEqual({
      outcome: "signed-in",
      accountId: "100000000000000000001",
      email: "test.user@example.com",
      emailVerified: true,
    });
  });

  it("exchanges the code for the redirect address it was given", async () => {
    const google = fakeGoogleSignIn();

    await google.adapter.finishSignIn({ code: "the-code", redirectUri });

    expect(google.tokenRequests).toEqual([
      {
        code: "the-code",
        client_id: fakeClientId,
        client_secret: "test-client-secret",
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      },
    ]);
  });

  it("fails when Google refuses the code", async () => {
    const google = fakeGoogleSignIn();
    google.willRefuseTheCode();

    const result = await google.adapter.finishSignIn({
      code: "used-code",
      redirectUri,
    });

    expect(result).toEqual({
      outcome: "failed",
      reason: "Google refused the code: invalid_grant",
    });
  });

  it("fails when the ID token was issued for another app", async () => {
    // The recorded token response with only `aud` changed.
    const google = fakeGoogleSignIn();
    google.willSignIn({
      audience: "200000000000-other.apps.googleusercontent.com",
    });

    const result = await google.adapter.finishSignIn({
      code: "the-code",
      redirectUri,
    });

    expect(result).toEqual({
      outcome: "failed",
      reason: "The ID token isn't for this app",
    });
  });

  it("fails when Google can't be reached", async () => {
    const google = fakeGoogleSignIn();
    google.willBeUnreachable();

    const result = await google.adapter.finishSignIn({
      code: "the-code",
      redirectUri,
    });

    expect(result).toEqual({
      outcome: "failed",
      reason: "Google didn't answer",
    });
  });

  it("sends the browser to Google asking only for the basic profile and email", () => {
    const google = fakeGoogleSignIn();

    const url = new URL(
      google.adapter.signInUrl({ redirectUri, state: "the-state" }),
    );

    expect(url.origin + url.pathname).toBe(
      "https://accounts.google.com/o/oauth2/v2/auth",
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: fakeClientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile",
      state: "the-state",
      prompt: "select_account",
    });
  });
});
