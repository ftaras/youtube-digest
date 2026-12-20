# Database changes and settings are additive only

Migrations only add tables and columns, and new settings (environment variables) are only ever added. Removing or renaming either happens in a later release, once no running version uses the old shape, and an applied migration is permanent: a mistake is fixed by a new migration. Old code regularly runs against the newest schema and settings: migrations are applied before the new revision takes traffic, scheduled jobs keep running the `production` image during a deploy, and a rollback starts older code with today's settings without touching the database.

## Consequences

- A rollback only ever changes code, never data or settings.
- Removing anything from the schema or the settings takes two releases.
