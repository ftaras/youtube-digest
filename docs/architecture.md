# Architecture

How YouTube Digest fits together, drawn for an engineer joining the project: which parts there are, how they talk to each other, where they run and how code reaches production. GitHub draws the Mermaid diagrams in place.

The diagrams show the v1 design: structure and flow only. The details live in one place each, and this file links to them:

- Numbers, schedules, settings, edge cases, pages and the data model: the spec, issue #3.
- What has been built so far: the closed tickets in GitHub Issues.
- Why it is built this way: [`docs/adr/`](adr/).
- What the words mean: [`GLOSSARY.md`](../GLOSSARY.md).
- Commands, stack and workflow rules: [`AGENTS.md`](../AGENTS.md).

Much of this isn't built yet. Before you look for a module or workflow in the code, check whether its ticket is closed.

## 1. The parts

Four parts share one Postgres database and never call each other. They coordinate only through rows in it (ADR 0002). People use the Website and Telegram; the scheduled parts talk to outside services.

```mermaid
flowchart LR
    user(["User"])
    admin(["Admin"])

    subgraph app["YouTube Digest: one image"]
        website["Website"]
        finder["Video Finder<br/>scheduled"]
        writer["Summary Writer<br/>scheduled"]
        sender["Digest Sender<br/>on the Digest schedule"]
    end

    db[("Postgres")]

    google["Google sign-in"]
    youtube["YouTube"]
    gemini["Gemini"]
    telegram["Telegram"]

    user --> website
    admin --> website
    user -. "reads Digests in" .-> telegram

    website --> google
    website --> youtube
    website <-- "webhook and replies" --> telegram

    finder --> youtube
    writer --> gemini
    sender --> telegram

    website <--> db
    finder <--> db
    writer <--> db
    sender <--> db
```

The [README](../README.md#how-it-will-work) says what each part does and where it runs.

## 2. Where it runs

Two GitHub environments hold the secrets and release them only to workflows on `main`. `production` deploys the Website, and `jobs` runs the scheduled parts. GitHub signs in to Google Cloud with a short-lived token, never a stored key. The scheduled parts pull the image from ghcr.io; Cloud Run gets its own copy in Artifact Registry (ADR 0004). [`scripts/setup.sh`](../scripts/setup.sh) provisions everything outside the repo.

```mermaid
flowchart TB
    subgraph gh["GitHub"]
        repo["main"]
        ci["CI workflow"]
        deploy["Deploy workflow<br/>environment: production"]
        rollback["Rollback workflow, run by hand<br/>environment: production"]
        jobs["Video Finder, Summary Writer,<br/>Digest Sender workflows<br/>environment: jobs"]
        keepalive["Keepalive workflow"]
        ghcr[("ghcr.io")]
    end

    subgraph gcp["Google Cloud"]
        wif["Workload Identity Federation"]
        ar[("Artifact Registry")]
        run["Cloud Run: Website"]
        oauth["Google sign-in client"]
    end

    subgraph ext["Outside services"]
        neon[("Neon Postgres")]
        gem["Gemini API"]
        tg["Telegram Bot API"]
        yt["YouTube"]
    end

    repo -- "PRs and pushes" --> ci
    repo -- "merge" --> deploy
    deploy -- "push image" --> ghcr
    deploy -- "signs in, no key" --> wif
    deploy -- "push image" --> ar
    deploy -- "new revision" --> run
    deploy -- "migrations" --> neon
    ar --> run
    ghcr -- "earlier image" --> rollback
    rollback -- "copy image if needed" --> ar
    rollback -- "new revision" --> run
    ghcr -- "production image" --> jobs
    keepalive -- "re-enables schedules" --> jobs
    keepalive -. "alert on failure" .-> tg

    run --> neon
    run --> oauth
    run --> yt
    run <-- "webhook and replies" --> tg
    jobs --> neon
    jobs --> gem
    jobs --> tg
    jobs --> yt
```

## 3. One image, one start command per part

Every part ships in the one image built from the [`Dockerfile`](../Dockerfile) (ADR 0007). Each start command is a file in `src/commands/`. It checks only its own part's settings. The two GitHub environments keep the Website's secrets away from the scheduled parts. The Website serves requests; every other command does one run and exits.

```mermaid
flowchart LR
    image[["Image<br/>tagged with the commit SHA"]]
    image --> website["website<br/>default command, serves"]
    image --> migrate["migrate<br/>applies migrations, exits"]
    image --> jobs["one command per scheduled part<br/>one run, exits"]
    website & migrate & jobs --> settings["src/settings.ts<br/>one schema per command"]
```

## 4. Inside the code

Each part has an entry point that performs one run, or for the Website one request, and returns. Domain modules own the rules. Adapters wrap every outside service, and the clock. Settings is in diagram 3.

```mermaid
flowchart TB
    commands["src/commands/<br/>start commands"]
    website["src/website/<br/>Hono app: pages, sign-in, Telegram webhook"]

    subgraph domain["Domain modules"]
        video["Video lifecycle"]
        channel["Channel lifecycle"]
        digest["Digest builder and sender"]
        runs["Run records and safe logger"]
        schedule["Run schedule"]
        times["Display times"]
    end

    subgraph adapters["Adapters: faked in tests"]
        a1["YouTube"]
        a2["Gemini"]
        a3["Telegram"]
        a4["Google sign-in"]
        a5["Clock"]
    end

    db["src/db/<br/>Drizzle client, schema, migration runner"]
    pg[("Postgres")]

    commands --> website
    commands --> domain
    commands --> db
    website --> domain
    website --> adapters
    domain --> adapters
    domain --> db
    website --> db
    db --> pg
```

## 5. The domain

The core words from [`GLOSSARY.md`](../GLOSSARY.md) and how they relate. The tables behind them are in the spec and the migrations.

```mermaid
flowchart LR
    allowlist["Allowlist"] -- "lets in" --> user["User"]
    user -- "has" --> sub["Subscription<br/>with Note and Tags"]
    sub -- "to" --> channel["Channel"]
    channel -- "publishes" --> video["Video"]
    video -- "has at most one" --> summary["Summary"]
    video -- "is tried in" --> attempt["Attempt"]
    digest["Digest"] -- "sent to" --> user
    digest -- "lists" --> video
```

## 6. Video status is the queue

There is no queue library. A Video's status is the queue (ADR 0002), and a Summary Writer claims a Video in one atomic statement, so two Summary Writers never take the same one. The spec's "Writing Summaries" and "Retry" sections say when each transition happens.

```mermaid
stateDiagram-v2
    [*] --> New : found
    [*] --> Skipped : found, too long
    New --> Processing : claimed by a Summary Writer
    Processing --> Done : Summary written
    Processing --> New : no Summary yet, Attempts left
    Processing --> Error : no Attempts left
    Error --> New : Retry
    Skipped --> New : Retry
```

Channel status is derived from Subscriptions and check results; [`GLOSSARY.md`](../GLOSSARY.md) defines Active, Unavailable and Idle.

## 7. From upload to Digest

The scheduled parts never start each other. A Video moves on only when the next part finds it in the database on its own next run.

```mermaid
sequenceDiagram
    participant YT as YouTube
    participant VF as Video Finder
    participant DB as Postgres
    participant SW as Summary Writer
    participant G as Gemini
    participant DS as Digest Sender
    participant TG as Telegram

    VF->>YT: what's new on each Channel?
    VF->>DB: record new Videos
    SW->>DB: claim a New Video
    SW->>G: the Video's YouTube URL
    G-->>SW: Summary
    SW->>DB: save the Summary
    DS->>DB: which Done, Error or Skipped Videos hasn't each User received?
    DS->>TG: the User's Digest
    DS->>DB: record what was received
```

Every run of these three parts writes a run record, which the Admin reads on the Statistics page.

## 8. Signing in and connecting Telegram

Google proves who someone is, and the Allowlist decides whether they get in (ADR 0001). The Website checks the Allowlist again on every request, so removing someone takes effect on their next request.

```mermaid
sequenceDiagram
    actor P as Person
    participant W as Website
    participant G as Google
    participant DB as Postgres

    P->>G: sign in with Google
    G-->>W: who this is
    W->>DB: the Admin, or on the Allowlist?
    alt allowed
        W-->>P: session
    else not allowed
        W-->>P: turned away
    end
    P->>W: every later request
    W->>DB: still on the Allowlist?
```

A User connects Telegram once, so the Digest Sender knows their private chat with the bot.

```mermaid
sequenceDiagram
    actor U as User
    participant W as Website
    participant DB as Postgres
    participant TG as Telegram

    U->>W: Connect Telegram
    W->>DB: one-time code
    W-->>U: open the bot with the code
    U->>TG: Start
    TG->>W: webhook with the code
    W->>DB: save the User's chat
    W->>TG: confirm to the User
```

## 9. From a PR to production

[`AGENTS.md`](../AGENTS.md) has the workflow rules. The live version is the image tagged `production`, so it can be older than `main`, and `/health` shows its commit.

```mermaid
flowchart LR
    pr["PR"] --> ci{"CI green?"}
    ci -- no --> pr
    ci -- yes --> merge["Squash merge"]
    merge --> docs{"Docs only?"}
    docs -- yes --> same(["Production unchanged"])
    docs -- no --> deploy["Deploy"]
    deploy --> health{"New revision healthy?"}
    health -- no --> same
    health -- yes --> live(["Traffic moves,<br/>production tag moves"])
```

A deploy starts the new revision with no traffic, and moves traffic only after `/health` on it answers with the new commit and reaches the database (ADR 0006). Rollback, drawn below, never touches the database, because migrations and settings are only ever added (ADR 0005).

```mermaid
sequenceDiagram
    participant D as Deploy workflow
    participant R as Registries
    participant DB as Postgres
    participant CR as Cloud Run

    D->>R: push the image, tagged with the SHA
    D->>DB: apply migrations
    D->>CR: new revision, no traffic
    D->>CR: /health on the new revision
    alt healthy, right SHA
        D->>CR: move traffic
        D->>R: move the production tag
    else not healthy
        D-->>D: stop, production unchanged
    end
```

```mermaid
flowchart LR
    start(["Run Rollback"]) --> pick["Pick an earlier<br/>successful deploy"]
    pick --> rev["New revision from its image,<br/>no traffic, database untouched"]
    rev --> health{"Healthy?"}
    health -- no --> same(["Production unchanged"])
    health -- yes --> live(["Traffic moves,<br/>production tag moves"])
```

## 10. Logs and alerts

Workflow logs are public (ADR 0002). The scheduled parts write to them only through the safe logger, which never prints who subscribes to what. Full error details go to the run records, which only the Admin sees. A failed run messages the Admin on Telegram.

```mermaid
flowchart LR
    job["Video Finder, Summary Writer<br/>or Digest Sender run"] --> logger["Safe logger"] --> log["Public workflow log"]
    job --> records[("Run records")] --> stats["Statistics page<br/>Admin only"]
    job -- "on failure" --> alert["Telegram alert<br/>to the Admin"]
    keepalive["Keepalive run"] -- "on failure" --> alert
```

## 11. Tests

Tests drive the app through two seams: a part's entry point (one run, or one in-process request to the Website) and the adapters. Nothing inside the process is mocked. Tests use a real Postgres in Docker, and each test file gets its own copy of a migrated template database.

```mermaid
flowchart LR
    test["Test"] --> entry["Entry point<br/>one run or one request"]
    entry --> code["Domain modules"]
    code --> fakes["Fake adapters"]
    code --> pg[("Its own copy of<br/>the migrated database")]
```
