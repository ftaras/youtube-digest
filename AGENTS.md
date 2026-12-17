# YouTube Digest

Watches chosen YouTube channels and podcasts for new episodes, writes short AI summaries, and sends a periodic digest so the owner can decide what is worth watching in full.

This is also a learning project: the full software lifecycle with AI coding agents (Claude Code first, others later), driven by Matt Pocock's skills in `.agents/skills/` (mirrored to `.claude/skills/` for Claude Code). `CLAUDE.md` only imports this file, so keep all agent instructions here.

## Stack

- TypeScript (strict), Node 22, ES modules
- Vitest for tests, ESLint (typescript-eslint strict, type-checked), Prettier
- GitHub Actions for CI (`.github/workflows/ci.yml`)

## Commands

- `npm run check`: typecheck, lint, format check and tests, the same as CI. Run it before every commit.
- `npm test` / `npm run test:watch`: tests only.
- `npm run format`: apply Prettier.

## Workflow

Default flow for any change: `/grill-with-docs` → `/to-spec` → `/to-tickets` → `/implement` (drives `/tdd`, ends with `/code-review`) → PR written with the `pr` skill. Run `/retro` after a long session. Not sure which skill fits: `/ask-matt`.

## Constraints

- Keep running costs minimal: prefer free sources (RSS feeds, published captions) over paid APIs, and the cheapest model that does the job.
- Never commit secrets. API keys live in GitHub Actions secrets or a local `.env` (gitignored).

## Agent skills

### Issue tracker

Issues and specs live in this repo's GitHub Issues. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage roles, each label named after its role. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root, created lazily. See `docs/agents/domain.md`.
