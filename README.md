# YouTube Digest

Watches the YouTube Channels each User subscribes to, writes a short AI Summary of every Video they publish while a User is subscribed, and sends each User a periodic Digest in Telegram (how often is set by the Digest Sender's schedule), so they can decide what is worth watching in full.

It is also a learning project: the full software lifecycle with AI coding agents (Claude Code first), from requirements and spec-driven tickets through TDD and CI/CD to deployment, driven by [Matt Pocock's skills](https://github.com/mattpocock/skills).

## Status

The v1 requirements are settled and recorded in the docs below. The app is being built ticket by ticket: so far the Website answers only `/health`.

## How it will work

| Part           | Runs on                                                         | Does                                                                                                                      |
| -------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Website        | Google Cloud Run                                                | Google sign-in for people on the Allowlist, managing Subscriptions, Notes and Tags, connecting Telegram, Summaries, Retry |
| Video Finder   | GitHub Actions, scheduled (hourly by default)                   | Finds new Videos on every Channel                                                                                         |
| Summary Writer | GitHub Actions, scheduled (hourly by default)                   | Gives each Video's YouTube link to Gemini and saves the Summary                                                           |
| Digest Sender  | GitHub Actions, scheduled (its schedule is the Digest schedule) | Sends each User their Digest every time it runs                                                                           |

Summary Writer is a role: v1 has one kind, the **Gemini Summary Writer**, which gives Gemini each Video's YouTube link (ADR 0003). Other kinds, such as one using a local model, can later take Videos from the same database.

All parts ship as one container image and share one Postgres database. The target running cost is €0 a month.

## Docs

- [`docs/architecture.md`](docs/architecture.md): diagrams of how the parts talk to each other, where they run and how code reaches production. Start here if you are new.
- [`GLOSSARY.md`](GLOSSARY.md): the project's vocabulary (User, Channel, Subscription, Video, Summary, Digest, Digest schedule, Channel and Video statuses).
- [`docs/adr/`](docs/adr/): architecture decisions and the reasons behind them.
- [`AGENTS.md`](AGENTS.md): instructions for AI coding agents, including commands and workflow rules.

## Development

Requires Node 22 (see `.nvmrc`) and Docker: the tests start a throwaway Postgres through Testcontainers.

```sh
npm ci
npm run check   # typecheck, lint, format check and tests, the same as CI
```

Every setting the app reads is listed in [`.env.example`](.env.example), with its default and what it does.

Every part ships in one image. To build it and start the Website, with the settings in `.env` (leave `APP_VERSION` out of it, or it hides the version the build sets):

```sh
docker build --build-arg APP_VERSION="$(git rev-parse HEAD)" --tag youtube-digest .
docker run --rm --env-file .env youtube-digest node dist/commands/migrate.js
docker run --rm --env-file .env --publish 8080:8080 youtube-digest
curl localhost:8080/health
```

## One-time setup

Production needs cloud accounts, API keys, a Telegram bot and GitHub settings. A guided script walks you through all of it, opening each page and checking each step:

```sh
npm ci
scripts/setup.sh
```

It needs `git`, Node, `gh`, `gcloud`, `jq`, `openssl` and `curl`. Re-running it skips the steps already done. What you type is kept in `.env.setup` (gitignored) so a re-run can resume; GitHub holds every secret, so you can delete that file afterwards.
