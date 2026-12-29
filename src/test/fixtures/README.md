# Recorded API fixtures

Real responses from YouTube, Gemini and Telegram, recorded by hand in the spike (#5) between 2026-12-21 and 2026-12-23, and from Google sign-in, recorded by the sign-in ticket (#11) on 2026-12-29, for the test fakes to replay. Fakes replay these, so they can't drift from what the services send; `AGENTS.md` says how to cover a case that isn't recorded here.

Each JSON file holds `recordedAt`, a `note` on what it shows, the `request` that was sent and the `response` (status, the headers that matter, body); the Gemini files also hold `durationMs`, how long the call took. The webhook fixtures describe what Telegram sends us, so they hold only a `request`. `youtube/feed.xml` is the raw feed with the recording date and its quirks in a comment.

Everything is scrubbed, because the repo is public: keys and tokens are `<PLACEHOLDERS>`; Telegram users, chats and the bot have made-up IDs and names (`2000000001` / `test_user`, `1000000001` / `example_digest_bot`). Only public channels unrelated to the family appear.

## YouTube

| File                                  | Shows                                                                                                                         |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `feed.xml`                            | A channel's RSS feed: 15 entries, mixing Shorts (link `/shorts/ID`), normal uploads and finished streams (link `/watch?v=ID`) |
| `videos-list-normal.json`             | `videos.list` for a normal upload                                                                                             |
| `videos-list-upcoming.json`           | An upcoming stream: `liveBroadcastContent: "upcoming"`, duration `P0D`, only `scheduledStartTime`                             |
| `videos-list-live.json`               | A stream in progress: `"live"`, duration `P0D`, no `actualEndTime`                                                            |
| `videos-list-finished-stream.json`    | A finished stream: `"none"`, `actualEndTime` set, real duration                                                               |
| `videos-list-members-only.json`       | A members-only upload; indistinguishable from a public one                                                                    |
| `videos-list-not-found.json`          | A nonexistent ID: `items: []`. Private and deleted uploads are expected to answer the same, but none was recorded             |
| `feed-not-found.json`                 | A channel ID that doesn't exist: the feed answers 404 with an HTML error page, not XML                                        |
| `channels-list-handle.json`           | `channels.list` resolving an @handle                                                                                          |
| `channels-list-handle-not-found.json` | An unknown handle: no `items` key at all                                                                                      |

## Gemini

`generateContent` with a YouTube URL. Every file carries the request the spike chose: prompt, response schema, 0.5 fps and low media resolution (findings on #3). The model is `gemini-3.8-flash`, falling back to `gemini-3.5-flash-lite` on a 503 or a per-day 429; each file's URL names the model it was sent to. Two files from `gemini-3.8-flash`, `generate-content-ok.json` and `generate-content-429-per-day.json`, were recorded before the prompt gained the words "exactly one sentence per array item"; the rest carry the final prompt.

| File                                        | Shows                                                                                               |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `generate-content-ok.json`                  | A Summary from `gemini-3.8-flash`, as JSON matching the response schema                             |
| `generate-content-ok-flash-lite.json`       | A Summary from the fallback, `gemini-3.5-flash-lite`                                                |
| `generate-content-429-per-minute.json`      | 429 `RESOURCE_EXHAUSTED` for the free tier's input tokens per minute, with `RetryInfo.retryDelay`   |
| `generate-content-429-per-day.json`         | 429 `RESOURCE_EXHAUSTED` for the free tier's requests per day, with a `retryDelay` of most of a day |
| `generate-content-503-unavailable.json`     | 503 `UNAVAILABLE`, "high demand"                                                                    |
| `generate-content-403-not-public.json`      | 403 `PERMISSION_DENIED` for a members-only upload; nonexistent IDs answer the same                  |
| `generate-content-400-too-many-tokens.json` | 400 `INVALID_ARGUMENT` when the upload's tokens exceed the model's 1,048,576-token input limit      |

## Telegram

| File                              | Shows                                                                                                                                                 |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `send-ok.json`                    | `sendMessage` success                                                                                                                                 |
| `send-blocked.json`               | 403 "Forbidden: bot was blocked by the user"                                                                                                          |
| `send-chat-not-found.json`        | 400 "Bad Request: chat not found"                                                                                                                     |
| `chat-action-429.json`            | 429 "Too Many Requests: retry after N" with `parameters.retry_after`; recorded from `sendChatAction`, whose error body is the same as `sendMessage`'s |
| `webhook-start-with-code.json`    | The update the webhook receives when a User taps Start on `t.me/<bot>?start=<code>`                                                                   |
| `webhook-start-without-code.json` | A plain `/start` with no code                                                                                                                         |

## Google sign-in

Recorded by `scripts/record-google-sign-in.ts`, which a human runs because it needs a real sign-in in a browser. The sign-in asks for `openid email profile`. The account ID is `100000000000000000001`, the email `test.user@example.com`, the name `Test User` with a made-up picture address, and the client ID `100000000000-example.apps.googleusercontent.com`. `src/test/fakes/google-sign-in.ts` is the real adapter with `fetch` answering from these files; a test changes the ID token's claims (account, email, `email_verified`, `aud`) to cover other people.

| File                          | Shows                                                                                                                                              |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `callback-ok.json`            | The callback the browser comes back with after signing in: `state`, `iss`, `code`, `scope`, `authuser`, `prompt`                                   |
| `callback-access-denied.json` | The callback after pressing Cancel: `error=access_denied` and `state`, no code                                                                     |
| `token-ok.json`               | The token endpoint's answer to a fresh code. The `id_token` is re-encoded with scrubbed claims and the signature `<SIGNATURE>`; no `refresh_token` |
| `token-invalid-grant.json`    | 400 `invalid_grant` for a code used a second time                                                                                                  |

## Refreshing

Record again rather than edit by hand: send the request in the file (with real keys from `.env.setup`), replace the response, set `recordedAt`, and scrub before committing. For Google sign-in, run `node scripts/record-google-sign-in.ts`, which scrubs as it writes; read its files before committing all the same. Some need setup: the upcoming and live items need a channel that has one at that moment; `send-blocked` needs the bot blocked from a test account; the webhook updates are read with `getUpdates` while the webhook is deleted, after which the webhook must be set again with the same URL, `secret_token` and `allowed_updates: ["message"]`.
