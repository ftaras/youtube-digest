# Sessions live in a signed cookie, not in a session table

The cookie holds the User, their session number and an expiry date. Every request already loads the User, so comparing the number costs no extra query. "Sign out on all devices" adds 1 to the number, which cancels every cookie that User has.

## Considered Options

- **A session table**: could cancel one device and list signed-in devices, but adds a table, writes to renew sessions and cleanup, for about ten Users.
- **A signed cookie without a number**: nothing to store, but a stolen cookie could be stopped only by removing the person from the Allowlist or changing `SESSION_SECRET` for everyone.

## Consequences

- A plain "Sign out" doesn't cancel a stolen copy of that cookie; "Sign out on all devices" does.
- Users can't see or end one particular session from another device.
