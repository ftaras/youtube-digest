# YouTube Digest

Watches the YouTube Channels each User subscribes to, writes a short AI Summary of every Video they publish while a User is subscribed, and sends each User a periodic Digest so they can decide what is worth watching in full.

This is also a learning project: the full software lifecycle with AI coding agents (Claude Code first, others later), driven by Matt Pocock's skills in `.agents/skills/` (mirrored to `.claude/skills/` for Claude Code). `CLAUDE.md` only imports this file, so keep all agent instructions here.

## Stack

- TypeScript (strict), Node 22, ES modules
- Vitest for tests, ESLint (typescript-eslint strict, type-checked), Prettier
- GitHub Actions for CI (`.github/workflows/ci.yml`) and the deploy on merge (`deploy.yml`), which queues in the `production` concurrency group; run by hand, `deploy.yml` is the rollback. The scripts they share are in `scripts/`, each with Vitest tests (`move-production-tags.sh` and `copy-image-if-missing.sh` against registry containers)
- Postgres through Drizzle ORM and `pg`: tables in `src/db/schema.ts`, migrations in `migrations/`
- Testcontainers: tests run against a real Postgres in Docker. Database tests take the `db` fixture from `test` in `src/test/database.ts`: their file's own copy of the migrated template
- Recorded API responses: fakes (`src/test/fakes/`) and adapter tests (`src/adapters/`) for YouTube, Gemini, Telegram and Google sign-in replay `src/test/fixtures/`. For a case not recorded there, copy the closest recording in the test, change only what the case needs, and say what you changed. Its `README.md` lists each fixture and how to record it again
- zod, for the settings in `src/settings.ts`: one schema per start command, each setting also listed in `.env.example`
- Hono, served by `@hono/node-server`: the Website app is `createWebsite` in `src/website/app.tsx`, with pages in Hono JSX (`src/website/pages.tsx`); tests send it requests in-process through `testWebsite` in `src/test/website.ts`, whose `Browser` keeps cookies and signs in through the Google sign-in fake
- Production: the Website on Google Cloud Run (`europe-west1`), Postgres on Neon, a Telegram bot, and GitHub environments `production` and `jobs`. All of it is provisioned by the setup wizard `scripts/setup.sh`, which a human runs. A ticket that adds a GitHub secret, variable or piece of infrastructure adds a stage to it
- One Docker image (`Dockerfile`) for every part. Each start command is one file in `src/commands/`, run in the image as `node dist/commands/<name>.js`: `website` is the default command, `migrate` applies migrations. CI builds the image and smoke-tests `/health` on every PR

This lists what is installed. Before adding a dependency, service or piece of infrastructure, read the ADRs for that area in `docs/adr/`: Postgres (0009), the web framework (0008), hosting (0007) and background jobs (0002) are already decided there. The ticket that installs one adds it to this list.

## Commands

- `npm run check`: typecheck, lint, format check and tests, the same as CI. Run it before every commit.
- `npm test` / `npm run test:watch`: tests only. They need Docker running.
- `npm run db:generate`: write the next migration from changes to `src/db/schema.ts`. Migrations are generated, then reviewed.
- `npm run format`: apply Prettier.
- `npm run build`: compile `src/` to `dist/`, as the image does.

## Workflow

Default flow for any change: `/grill-with-docs` → `/to-spec` → `/to-tickets` → `/implement` (drives `/tdd`, ends with `/code-review`) → PR written with the `pr` skill. Run `/retro` after a long session. Not sure which skill fits: `/ask-matt`.

- Every merge to `main` deploys to production, except merges that change only docs (`docs/`, root `*.md`, `.claude/`, `.agents/`). What is live is the image tagged `production` (ADR 0004): after a docs-only merge, a failed deploy or a rollback it is older than `main`, and `/health` shows its version. Each ticket gets a short-lived branch named `<type>/<short-name>`, a PR into `main`, and a squash merge.
- PR titles follow Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:`, `ci:`). The squash commit takes the PR title.
- Before asking for a merge, run `gh pr update-branch <number>` when the PR is behind `main`: branch protection merges only up-to-date branches with green CI.
- When a change adds, removes or renames a part, workflow, module, adapter, Video status or deploy step, update its diagram in `docs/architecture.md`.
- Database migrations and settings (environment variables) are additive: add tables, columns and settings, and remove or rename them only in a later release once no running version uses them. An applied migration is permanent; fix a mistake with a new migration. Why: `docs/adr/0005-additive-only-database-changes.md`.

## Constraints

- Keep running costs minimal: prefer free sources and free tiers (YouTube feeds, the YouTube Data API quota, Gemini's free tier) over paid APIs, and the cheapest model that does the job.
- Never commit secrets. API keys live in GitHub Actions secrets or a local `.env` (gitignored).

## Agent skills

### Issue tracker

Issues and specs live in this repo's GitHub Issues. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage roles, each label named after its role. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root, created lazily. See `docs/agents/domain.md`.
