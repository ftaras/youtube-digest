# The Website is server-rendered with Hono and htmx, not Next.js

Pages are rendered on the server with Hono's JSX, and htmx handles the few interactive parts: Retry, adding a Channel, editing the Allowlist. The Website is a handful of forms and lists for about ten family members. Next.js would add a React client, a heavier build and slower starts on a host that stops when idle, for no feature we need.

## Considered Options

- **Next.js**: the obvious choice for a TypeScript web app, with the biggest ecosystem, but heavier to start on Cloud Run and built around Vercel's hosting model (see ADR 0007).
- **A React single-page app plus a JSON API**: two halves to keep in sync for a few simple pages.

## Consequences

- Rich in-browser interactivity would mean revisiting this decision. Nothing in the current requirements needs it.
- Most Website behaviour can be tested with plain HTTP requests and the HTML they return, without a browser.
