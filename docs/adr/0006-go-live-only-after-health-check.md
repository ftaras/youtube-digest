# Deploys and rollbacks go live only after passing `/health`

Every deploy and rollback starts the new version without traffic and checks it with `/health`, which also tests the database. Traffic moves only if the check passes; otherwise the live version never changes. Cloud Run's automatic restart check stays on the simple "port is open" check, so a slow or briefly unavailable database never causes a loop of restarts.

## Considered Options

- **Sending all traffic to the new revision straight away**, trusting Cloud Run's startup check: a version with a wrong database URL or a broken migration would go live.
- **Pointing Cloud Run's automatic restart check at `/health`**: a restart fixes a broken container, not a broken database, so a slow Neon wake-up would turn into a restart loop and make the site worse.
