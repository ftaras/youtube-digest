# Postgres is the only data store

All state lives in one Postgres database: Users, the Allowlist, Subscriptions, Videos and their status, Summaries, Digest records and run records. Postgres lets a Summary Writer claim the next Video with one `SELECT … FOR UPDATE SKIP LOCKED` (ADR 0002), and every host and free tier offers it, so the database never ties us to where the Website runs (ADR 0007).

## Considered Options

- **MongoDB or Firestore**: no single-statement claim that locks a row, so two Summary Writers could take the same Video. Firestore would also tie us to Google Cloud.
- **SQLite, or a hosted version such as Turso**: no `SKIP LOCKED`, and only one connection can write at a time.
- **MySQL**: would also work, since it has `SKIP LOCKED`, but has fewer free hosts.

## Consequences

- The host can be swapped: moving is a dump, a restore and a new `DATABASE_URL`. v1 uses Neon's free tier, which sleeps when idle, so the first query after a quiet spell is slow. That is why ADR 0006 keeps `/health` off Cloud Run's restart check.
