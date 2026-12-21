# Recorded API fixtures

Real responses from YouTube, Gemini and Telegram, recorded by hand in the spike (#5) on 2026-12-21, for the test fakes to replay. Fakes replay these instead of inventing responses, so they can't drift from what the services send.

Each JSON file holds `recordedAt`, a `note` on what it shows, the `request` that was sent and the `response` (status, the headers that matter, body). The webhook fixtures describe what Telegram sends us, so they hold only a `request`. `youtube/feed.xml` is the raw feed with the recording date in a comment.

Everything is scrubbed, because the repo is public: keys and tokens are `<PLACEHOLDERS>`; Telegram users, chats and the bot have made-up IDs and names (`2000000001` / `test_user`, `1000000001` / `example_digest_bot`). Only public Channels unrelated to the family appear.

## YouTube

| File                                  | Shows                                                                                                                         |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `feed.xml`                            | A Channel's RSS feed: 15 entries, mixing Shorts (link `/shorts/ID`), normal uploads and finished streams (link `/watch?v=ID`) |
| `videos-list-normal.json`             | `videos.list` for a normal upload                                                                                             |
| `videos-list-upcoming.json`           | An upcoming stream: `liveBroadcastContent: "upcoming"`, duration `P0D`, only `scheduledStartTime`                             |
| `videos-list-live.json`               | A stream in progress: `"live"`, duration `P0D`, no `actualEndTime`                                                            |
| `videos-list-finished-stream.json`    | A finished stream: `"none"`, `actualEndTime` set, real duration                                                               |
| `videos-list-members-only.json`       | A members-only upload; indistinguishable from a public one                                                                    |
| `videos-list-not-found.json`          | An ID YouTube doesn't return (private, deleted or nonexistent): `items: []`                                                   |
| `channels-list-handle.json`           | `channels.list` resolving an @handle                                                                                          |
| `channels-list-handle-not-found.json` | An unknown handle: no `items` key at all                                                                                      |

## Gemini

`generateContent` with a YouTube URL, model and settings as in each file's request.

| File                                        | Shows                                                                                             |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `generate-content-ok.json`                  | A Summary written, as JSON matching the response schema                                           |
| `generate-content-429-per-minute.json`      | 429 `RESOURCE_EXHAUSTED` for the free tier's input tokens per minute, with `RetryInfo.retryDelay` |
| `generate-content-503-unavailable.json`     | 503 `UNAVAILABLE`, "high demand"; common on the free tier                                         |
| `generate-content-403-not-public.json`      | 403 `PERMISSION_DENIED` for a members-only Video; private and nonexistent Videos answer the same  |
| `generate-content-400-too-many-tokens.json` | 400 `INVALID_ARGUMENT` when the Video's tokens exceed the model's 1,048,576-token input limit     |

## Telegram

| File                              | Shows                                                                                                                                                 |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `send-ok.json`                    | `sendMessage` success                                                                                                                                 |
| `send-blocked.json`               | 403 "Forbidden: bot was blocked by the user"                                                                                                          |
| `send-chat-not-found.json`        | 400 "Bad Request: chat not found"                                                                                                                     |
| `chat-action-429.json`            | 429 "Too Many Requests: retry after N" with `parameters.retry_after`; recorded from `sendChatAction`, whose error body is the same as `sendMessage`'s |
| `webhook-start-with-code.json`    | The update the webhook receives when a User taps Start on `t.me/<bot>?start=<code>`                                                                   |
| `webhook-start-without-code.json` | A plain `/start` with no code                                                                                                                         |

## Refreshing

Record again rather than edit by hand: send the request in the file (with real keys from `.env.setup`), replace the response, set `recordedAt`, and scrub before committing. Some need setup: the upcoming and live items need a Channel that has one at that moment; `send-blocked` needs the bot blocked from a test account; the webhook updates are read with `getUpdates` while the webhook is deleted, after which the webhook must be set again with the same URL, `secret_token` and `allowed_updates: ["message"]`.
