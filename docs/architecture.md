# Architecture

A map of YouTube Digest for an engineer joining the project: what the parts are, how they talk to each other, where they run and how code reaches production. The diagrams are Mermaid, so GitHub draws them in place.

Most of the app is still being built ticket by ticket. The diagrams show the design settled in the spec (issue #3), the [glossary](../GLOSSARY.md) and the [ADRs](adr/). Where it matters, a diagram marks what exists today with a solid border and what is planned with a dashed one. The words (User, Channel, Video, Summary, Digest, Attempt, Retry and the statuses) mean exactly what `GLOSSARY.md` says.

**Built so far**: the container image, the `website` start command answering `/health`, the `migrate` start command, settings validation, the test database, the PR pipeline (CI), and the cloud accounts and secrets that `scripts/setup.sh` provisions. **Not built yet**: every page, sign-in, the three scheduled jobs, Telegram, deploy and rollback.

## Contents

1. [The system in one picture](#1-the-system-in-one-picture)
2. [Where everything runs](#2-where-everything-runs)
3. [One image, one start command per part](#3-one-image-one-start-command-per-part)
4. [Inside the code](#4-inside-the-code)
5. [The data model](#5-the-data-model)
6. [Video status: Postgres is the queue](#6-video-status-postgres-is-the-queue)
7. [Channel status](#7-channel-status)
8. [From upload to Digest](#8-from-upload-to-digest)
9. [How a Summary Writer run works](#9-how-a-summary-writer-run-works)
10. [How a Digest Sender run works](#10-how-a-digest-sender-run-works)
11. [Signing in](#11-signing-in)
12. [Connecting Telegram](#12-connecting-telegram)
13. [From a PR to production](#13-from-a-pr-to-production)
14. [Deploy and rollback in detail](#14-deploy-and-rollback-in-detail)
15. [Secrets and settings](#15-secrets-and-settings)
16. [Logs, alerts and keeping schedules alive](#16-logs-alerts-and-keeping-schedules-alive)
17. [Working locally and testing](#17-working-locally-and-testing)
18. [Where to read next](#18-where-to-read-next)

## 1. The system in one picture

Four parts share one Postgres database and never call each other: they only read and write rows (ADR 0002). People use the Website and Telegram; everything else talks to outside services.

```mermaid
flowchart LR
    user(["User<br/>(family member on the Allowlist)"])
    admin(["Admin<br/>(one User, ADMIN_EMAIL)"])

    subgraph app["YouTube Digest (one image)"]
        website["Website<br/>Hono + htmx"]
        finder["Video Finder<br/>hourly"]
        writer["Summary Writer<br/>hourly"]
        sender["Digest Sender<br/>Digest schedule"]
    end

    db[("Postgres<br/>(Neon)")]

    google["Google sign-in"]
    youtube["YouTube<br/>RSS feeds + Data API"]
    gemini["Gemini API"]
    telegram["Telegram Bot API"]

    user -- "browser" --> website
    admin -- "browser" --> website
    user -. "reads Digests in" .-> telegram

    website -- "OAuth" --> google
    website -- "resolve a pasted Channel" --> youtube
    telegram -- "webhook: /start code" --> website
    website -- "bot replies" --> telegram

    finder -- "new uploads" --> youtube
    writer -- "YouTube URL in, Summary out" --> gemini
    sender -- "Digest messages" --> telegram

    website <--> db
    finder <--> db
    writer <--> db
    sender <--> db
```

| Part           | Runs on                                            | Does                                                                                  |
| -------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Website        | Google Cloud Run, wakes on request                 | Sign-in, Subscriptions, Notes and Tags, the Videos page, Retry, Telegram, Admin pages |
| Video Finder   | GitHub Actions, hourly by default                  | Reads every Active and Unavailable Channel's feed and records new uploads as Videos   |
| Summary Writer | GitHub Actions, hourly by default                  | Claims New Videos and asks Gemini for a Summary of each YouTube URL (ADR 0003)        |
| Digest Sender  | GitHub Actions, `17 5,17 * * *` (05:17, 17:17 UTC) | Sends each connected User the Videos they haven't received yet                        |

## 2. Where everything runs

Two GitHub environments hold the secrets, and each hands them only to workflows on `main`. `production` deploys the Website; `jobs` runs the scheduled parts. GitHub signs in to Google Cloud with a short-lived token, never a stored key. Background jobs pull the image from ghcr.io (free inside Actions); Cloud Run gets its own copy in Artifact Registry at deploy time (ADR 0004).

```mermaid
flowchart TB
    dev(["Engineer"])

    subgraph gh["GitHub"]
        repo["Repo: main<br/>PRs only, green check, squash merge"]
        ci["CI workflow<br/>every PR and push"]
        deploy["Deploy and Rollback workflows"]:::planned
        jobs["Video Finder, Summary Writer,<br/>Digest Sender, keepalive workflows"]:::planned
        envprod["Environment: production<br/>Website secrets"]
        envjobs["Environment: jobs<br/>job secrets"]
        ghcr[("ghcr.io<br/>every image, tag = SHA<br/>+ moving tag production")]
    end

    subgraph gcp["Google Cloud (europe-west1)"]
        wif["Workload Identity Federation<br/>this repo, refs/heads/main only"]
        deployer["Deploy service account<br/>deploy rights only"]
        ar[("Artifact Registry<br/>10 newest images + live one")]
        run["Cloud Run service: website<br/>max 2 instances<br/>runs as a no-permission account"]
        oauth["Google sign-in client"]
        budget["€1 budget alert"]
    end

    subgraph ext["Outside services (free tiers)"]
        neon[("Neon Postgres<br/>AWS Frankfurt")]
        gem["Gemini API<br/>own project, no card"]
        tg["Telegram bot"]
        yt["YouTube Data API"]
    end

    dev -- "PR" --> repo
    repo --> ci
    repo -- "merge to main" --> deploy
    deploy -. "uses" .- envprod
    jobs -. "uses" .- envjobs
    deploy -- "push image" --> ghcr
    deploy -- "OIDC token" --> wif --> deployer
    deployer -- "push image" --> ar
    deployer -- "new revision" --> run
    ar --> run
    ghcr -- "pull production image" --> jobs

    run --> neon
    run --> oauth
    run --> yt
    tg -- "webhook" --> run
    jobs --> neon
    jobs --> gem
    jobs --> tg
    jobs --> yt

    classDef planned stroke-dasharray: 5 5
```

Everything in the Google Cloud and outside-services boxes is provisioned by [`scripts/setup.sh`](../scripts/setup.sh), a wizard a human runs once. A ticket that adds a secret, a variable or a piece of infrastructure adds a stage to it.

## 3. One image, one start command per part

Every part ships in one image built from the [`Dockerfile`](../Dockerfile) (ADR 0007). Each start command is one file in `src/commands/`, checks only its own settings, does its work and exits (except the Website, which serves). The background parts never load Hono or open a port.

```mermaid
flowchart LR
    image[["Docker image<br/>node:22-alpine<br/>APP_VERSION = commit SHA"]]

    image --> w["node dist/commands/website.js<br/>(default command)<br/>serves port 8080"]
    image --> m["node dist/commands/migrate.js<br/>applies pending migrations, exits"]
    image --> vf["node dist/commands/video-finder.js<br/>one run, exits"]:::planned
    image --> sw["node dist/commands/summary-writer.js<br/>one run, exits"]:::planned
    image --> ds["node dist/commands/digest-sender.js<br/>one run, exits"]:::planned

    w --> sw1["loadSettings('website')"]
    m --> sm["loadSettings('migrate')"]
    vf --> sv["loadSettings('videoFinder')"]:::planned
    sw --> ss["loadSettings('summaryWriter')"]:::planned
    ds --> sd["loadSettings('digestSender')"]:::planned

    classDef planned stroke-dasharray: 5 5
```

The names of the planned command files are a guess; the tickets that add them decide.

## 4. Inside the code

Today's code and the modules the spec plans. Each part has an entry point that performs one run (or, for the Website, one request) and returns. Those entry points are what the tests drive. The outside world sits behind adapters, and adapters are the only thing tests fake.

```mermaid
flowchart TB
    subgraph commands["src/commands/ (start commands)"]
        cw["website.ts"]
        cm["migrate.ts"]
        cjobs["video-finder, summary-writer,<br/>digest-sender"]:::planned
    end

    subgraph website["src/website/"]
        app["app.ts: createWebsite()<br/>/health"]
        pages["Pages, sign-in, sessions, CSRF,<br/>Telegram webhook"]:::planned
    end

    subgraph domain["Domain modules (planned)"]
        vl["Video lifecycle<br/>every Video status change, claiming"]:::planned
        cl["Channel lifecycle<br/>resolve input, check results, status"]:::planned
        dg["Digest builder and sender"]:::planned
        rr["Run records + safe logger"]:::planned
        rs["Run schedule<br/>next run from a cron line"]:::planned
        dt["Display times<br/>DISPLAY_TIME_ZONE"]:::planned
    end

    subgraph adapters["Adapters (planned): faked in tests"]
        ayt["YouTube"]:::planned
        agem["Gemini"]:::planned
        atg["Telegram"]:::planned
        agoo["Google sign-in"]:::planned
        aclk["Clock"]:::planned
    end

    subgraph core["Shared"]
        settings["src/settings.ts<br/>one zod schema per start command"]
        dbc["src/db/client.ts<br/>Drizzle over a pg Pool"]
        schema["src/db/schema.ts<br/>tables"]
        mig["src/db/migrate.ts<br/>+ migration-guard.ts"]
    end

    pg[("Postgres")]

    cw --> app
    cm --> mig
    cjobs --> domain
    app --> pages
    pages --> domain
    domain --> adapters
    domain --> dbc
    app --> dbc
    commands --> settings
    dbc --> schema
    dbc --> pg
    mig --> pg

    classDef planned stroke-dasharray: 5 5
```

| Path                 | What lives there                                                                |
| -------------------- | ------------------------------------------------------------------------------- |
| `src/commands/`      | One file per start command                                                      |
| `src/settings.ts`    | Every setting, validated per start command; errors name settings, never values  |
| `src/website/`       | The Hono app; tests send it requests in-process                                 |
| `src/db/`            | Drizzle client, schema, migration runner and the additive-only guard (ADR 0005) |
| `src/test/`          | Testcontainers Postgres, the migrated template, the `db` fixture                |
| `migrations/`        | Generated SQL migrations, reviewed and permanent                                |
| `scripts/setup.sh`   | The one-time setup wizard                                                       |
| `.github/workflows/` | CI today; deploy, rollback, jobs and keepalive later                            |

## 5. The data model

Planned tables, described as concepts in the spec; the Drizzle migrations will define the exact columns. `src/db/schema.ts` is empty until the first ticket that needs a table. Channel status (Active, Unavailable, Idle) is mostly derived from Subscriptions rather than stored.

```mermaid
erDiagram
    USER ||--o{ SUBSCRIPTION : has
    CHANNEL ||--o{ SUBSCRIPTION : "is subscribed through"
    CHANNEL ||--o{ VIDEO : publishes
    CHANNEL ||--o{ UPCOMING_ITEM : "has upcoming"
    VIDEO ||--o| SUMMARY : "gets"
    VIDEO ||--o{ ATTEMPT : "is tried in"
    RUN ||--o{ ATTEMPT : "contains"
    USER ||--o{ RECEIVED_VIDEO : "has received"
    VIDEO ||--o{ RECEIVED_VIDEO : "was sent as"
    USER ||--o{ TELEGRAM_CODE : "connects with"

    USER {
        text google_account_id PK "the identity"
        text email
        text telegram_chat "optional"
        timestamp telegram_connected_at
    }
    ALLOWLIST {
        text email "case-insensitive; ADMIN_EMAIL always allowed"
    }
    CHANNEL {
        text youtube_channel_id PK
        text title
        timestamp failing_since
        timestamp unavailable_since
    }
    SUBSCRIPTION {
        timestamp subscribed_at
        text note "private"
        text_array tags "private"
    }
    VIDEO {
        text youtube_video_id PK
        text title
        int length
        timestamp published_at
        timestamp found_at
        enum status "New Processing Done Error Skipped"
        int attempts_used
        timestamp next_attempt_at
        text reason
        bool length_limit_off
        timestamp finished_at
    }
    SUMMARY {
        text language "uk or en"
        text text
        text_array key_points
        text gemini_model
    }
    UPCOMING_ITEM {
        text youtube_id
        timestamp scheduled_start
        timestamp first_seen
    }
    RECEIVED_VIDEO {
        enum status_when_sent
        timestamp sent_at
    }
    TELEGRAM_CODE {
        text code
        timestamp expires_at
    }
    RUN {
        enum part
        timestamp started_at
        timestamp ended_at
        enum outcome
        text cron_line
        text app_version
        text github_run_link
        text error_text
        json counts
    }
    ATTEMPT {
        text summary_writer
        timestamp started_at
        int duration
        enum outcome
        text reason
        int video_length
        text gemini_model
        int tokens_in
        int tokens_out
    }
```

## 6. Video status: Postgres is the queue

There is no job queue library: a Video's status is the queue (ADR 0002). A Summary Writer claims the next Video with one `SELECT … FOR UPDATE SKIP LOCKED`, so two writers, even on different machines, never take the same Video.

```mermaid
stateDiagram-v2
    [*] --> New : Video Finder finds an upload
    [*] --> Skipped : longer than VIDEO_FINDER_MAX_VIDEO_LENGTH_MINUTES

    New --> Processing : a Summary Writer claims it<br/>(fewest Attempts first, then oldest)
    Processing --> Done : Summary saved
    Processing --> New : Gemini usage limit (429)<br/>no Attempt counted
    Processing --> New : failed Attempt, Attempts left<br/>wait SUMMARY_WRITER_WAIT_BETWEEN_ATTEMPTS_MINUTES
    Processing --> New : stuck past SUMMARY_WRITER_STUCK_PROCESSING_MINUTES<br/>counts as a failed Attempt
    Processing --> Error : last allowed Attempt failed

    Error --> New : Retry (fresh Attempts)
    Skipped --> New : Retry (length limit turned off)

    Done --> [*]
```

A Retry on a Video that is already New, Processing or Done changes nothing and answers with its current status, so two people pressing Retry at once reset it only once.

## 7. Channel status

Only Subscriptions of Users still on the Allowlist count. The Video Finder checks Active and Unavailable Channels; Idle ones keep their Videos but aren't checked.

```mermaid
stateDiagram-v2
    [*] --> Active : first counted Subscription
    Active --> Unavailable : checks failing for<br/>VIDEO_FINDER_UNAVAILABLE_AFTER_HOURS
    Unavailable --> Active : one check works
    Active --> Idle : last counted Subscription gone
    Unavailable --> Idle : last counted Subscription gone
    Idle --> Active : a User subscribes again<br/>(uploads from while Idle are never brought in)
```

## 8. From upload to Digest

The three jobs run on their own schedules and never trigger each other. A Video moves along only because the next job finds it in the database on its next run, so the worst-case delay is roughly one period of each job.

```mermaid
sequenceDiagram
    autonumber
    participant YT as YouTube
    participant VF as Video Finder (hourly)
    participant DB as Postgres
    participant SW as Summary Writer (hourly)
    participant G as Gemini
    participant DS as Digest Sender (05:17, 17:17 UTC)
    participant TG as Telegram
    participant U as User

    Note over YT: A Channel publishes an upload
    VF->>DB: open a run record
    VF->>YT: read each Active and Unavailable Channel's RSS feed (free)
    VF->>YT: videos.list for new uploads (≤ 50 per call, 1 unit)
    VF->>DB: insert Video as New (or Skipped if too long)<br/>Shorts ignored, live streams wait as upcoming items
    VF->>DB: close the run record

    SW->>DB: free stuck Videos, then claim the next New Video (SKIP LOCKED)
    SW->>G: public YouTube URL + prompt
    G-->>SW: Summary (Ukrainian or English) + key points
    SW->>DB: save Summary, Video becomes Done, close the Attempt

    DS->>DB: each connected User's unreceived Done, Error and Skipped Videos
    DS->>TG: header, then one message per Video (about 1 per second)
    TG-->>U: Digest in their private chat with the bot
    DS->>DB: record each Video as received once its message went out
```

## 9. How a Summary Writer run works

A run never starts an Attempt it can't finish inside its budget, so GitHub's 50-minute timeout never kills it mid-Attempt.

```mermaid
flowchart TD
    start(["Run starts"]) --> rec["Open a run record"]
    rec --> stuck["Return Videos stuck in Processing to New<br/>(counts a failed Attempt, reason 'stuck')"]
    stuck --> budget{"time spent + ATTEMPT_TIMEOUT<br/>≤ RUN_BUDGET?"}
    budget -- no --> finish
    budget -- yes --> claim{"Claim an eligible New Video?<br/>SELECT … FOR UPDATE SKIP LOCKED"}
    claim -- "none left" --> finish
    claim -- "claimed: now Processing" --> ask["Send the YouTube URL to Gemini<br/>time limit ATTEMPT_TIMEOUT"]
    ask --> outcome{"Gemini answers"}
    outcome -- "Summary" --> done["Save Summary<br/>Video is Done"] --> budget
    outcome -- "429 usage limit" --> limit["Back to New, no Attempt counted<br/>stop the run"] --> finish
    outcome -- "other error or timeout" --> more{"Attempts left?"}
    more -- yes --> back["Back to New<br/>next Attempt after WAIT_BETWEEN_ATTEMPTS"] --> budget
    more -- no --> err["Video is Error<br/>reason in plain words"] --> budget
    finish["Close the run record with counts"] --> stop(["Exit"])
```

## 10. How a Digest Sender run works

Nothing is lost if a run is dropped or Telegram fails partway: a Video counts as received only once its message has gone out, so the next run sends the rest.

```mermaid
flowchart TD
    start(["Run starts"]) --> users["Users on the Allowlist<br/>with Telegram connected"]
    users --> each{"Next User?"}
    each -- "none left" --> close["Close the run record"] --> stop(["Exit"])
    each -- "yes" --> pick["Pick unreceived Videos from current Subscriptions,<br/>published since they subscribed:<br/>Done, Error, Skipped<br/>(+ Done after a Retry, marked 'Summary after Retry')"]
    pick --> any{"Anything to send?"}
    any -- no --> each
    any -- yes --> header["Send header: '19 Dec · 7 Videos (1 Error, 1 Skipped)'<br/>plus '…and N more on the website' past the limit"]
    header --> msg["Send next Video message, oldest first"]
    msg --> tg{"Telegram answers"}
    tg -- "ok" --> mark["Record Video as received"] --> next{"More Videos<br/>(≤ MAX_VIDEOS_PER_DIGEST)?"}
    next -- yes --> msg
    next -- no --> each
    tg -- "403 blocked / 400 chat not found" --> disc["Disconnect the User's Telegram"] --> each
    tg -- "429 retry after ≤ 30 s" --> wait["Wait N seconds"] --> msg
    tg -- "429 > 30 s, 5xx, network" --> skip["Stop for this User<br/>next run sends the rest"] --> each
```

## 11. Signing in

Google proves who someone is; the app's own Allowlist decides whether they get in (ADR 0001). There is no session table: the cookie is signed, and every request reloads the User and checks the Allowlist, so a removal takes effect on the next request.

```mermaid
sequenceDiagram
    autonumber
    actor P as Person
    participant W as Website (Cloud Run)
    participant G as Google sign-in
    participant DB as Postgres

    P->>W: GET /  (no session)
    W-->>P: Sign-in page
    P->>G: Sign in with Google
    G-->>W: callback with code
    W->>G: exchange code
    G-->>W: account ID, email, email verified?
    W->>DB: is the email on the Allowlist, or ADMIN_EMAIL?
    alt allowed and verified
        W->>DB: find or create the User by Google account ID
        W-->>P: signed cookie (HttpOnly, Secure, SameSite=Lax, 30 days, renewed on use)
    else not allowed
        W-->>P: "This app is private"
    end
    Note over P,DB: Every later request: verify cookie, load User, re-check the Allowlist
```

## 12. Connecting Telegram

One tap on the Website, one tap on Start in Telegram. Telegram calls the Website's webhook, the only route exempt from CSRF protection; it is checked by Telegram's secret-token header instead.

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant W as Website
    participant DB as Postgres
    participant TG as Telegram

    U->>W: Settings → Connect Telegram (POST)
    W->>DB: create one-time code (expires in WEBSITE_TELEGRAM_CODE_MINUTES)
    W-->>U: open the bot link t.me/BOT?start=CODE
    U->>TG: tap Start
    TG->>W: POST webhook, header X-Telegram-Bot-Api-Secret-Token
    W->>W: check the header against TELEGRAM_WEBHOOK_SECRET
    W->>DB: match and use up the code, save the User's chat
    W->>TG: sendMessage "Connected. Your next Digest: around 19:17"
    TG-->>U: confirmation in the private chat
```

## 13. From a PR to production

GitHub Flow with one protected branch. Every merge that changes code deploys; merges that change only docs (`docs/`, root `*.md`, `.claude/`, `.agents/`) don't. What is live is the image tagged `production`, so after a docs-only merge, a failed deploy or a rollback it can be older than `main`. `/health` tells you which commit is live.

```mermaid
flowchart LR
    branch["Short-lived branch<br/>type/short-name"] --> pr["PR into main<br/>Conventional Commit title"]
    pr --> ci{"CI: check"}
    ci -- red --> fix["Fix and push"] --> ci
    ci -- green --> uptodate{"Up to date with main?"}
    uptodate -- no --> update["gh pr update-branch"] --> ci
    uptodate -- yes --> merge["Squash merge"]
    merge --> docs{"Only docs changed?"}
    docs -- yes --> nodeploy(["No deploy<br/>production image unchanged"])
    docs -- no --> deploy["Deploy workflow"]:::planned
    deploy --> live(["New version live<br/>production tag moved"])

    classDef planned stroke-dasharray: 5 5
```

What the `check` job runs on every PR (`.github/workflows/ci.yml`), in order:

```mermaid
flowchart LR
    a["npm ci"] --> b["typecheck"] --> c["lint"] --> d["format check"] --> e["tests<br/>(Testcontainers Postgres)"]
    e --> f["docker build<br/>(not pushed)"] --> g["note image size"]
    g --> h["smoke test: migrate, start Website<br/>against a Postgres service"]
    h --> i{"/health returns<br/>status ok + this SHA?"}
```

## 14. Deploy and rollback in detail

A new revision takes traffic only after `/health` on it reports the exact SHA and reaches the database (ADR 0006). Any failure stops the pipeline and production stays as it was. Deploys and rollbacks share one queue, so they run one at a time. Both are planned (issues #9 and #10).

```mermaid
sequenceDiagram
    autonumber
    participant GH as Deploy workflow (env: production)
    participant GHCR as ghcr.io
    participant GCP as Google Cloud (via Workload Identity)
    participant AR as Artifact Registry
    participant DB as Neon Postgres
    participant CR as Cloud Run

    GH->>GH: build image, tag = commit SHA
    GH->>GHCR: push :SHA
    GH->>GCP: exchange GitHub OIDC token (main only, no keys)
    GH->>AR: push :SHA
    GH->>DB: run migrate (additive only, so the old revision keeps working)
    GH->>CR: deploy new revision with no traffic
    loop until it answers or retries run out
        GH->>CR: GET /health on the new revision's own URL
        CR->>DB: select 1 (5 s limit)
        CR-->>GH: {status: ok, version: SHA}?
    end
    alt healthy and version matches
        GH->>CR: send 100% of traffic to the new revision
        GH->>GHCR: move tag production → SHA
        Note over GHCR: scheduled jobs pick up the new image on their next run
    else unhealthy
        GH-->>GH: fail, leaving traffic and the production tag unchanged
    end
```

Rollback is a manual workflow. With no input it picks the newest earlier successful deploy, copies its image back from ghcr.io if Artifact Registry has cleaned it up, and repeats the health-check-then-switch steps. It never touches the database: because migrations and settings are additive only (ADR 0005), older code still runs on today's schema and settings.

```mermaid
flowchart LR
    start(["Run Rollback<br/>from main"]) --> pick["Pick newest successful deploy<br/>that is an ancestor of the live SHA"]
    pick --> none{"Found one?"}
    none -- no --> stop(["Stop with a message"])
    none -- yes --> have{"Image still in<br/>Artifact Registry?"}
    have -- no --> copy["Copy it from ghcr.io"] --> rev
    have -- yes --> rev["New revision, no traffic,<br/>today's settings, database untouched"]
    rev --> health{"/health ok<br/>and SHA matches?"}
    health -- no --> fail(["Fail; production unchanged"])
    health -- yes --> switch["Switch traffic<br/>move production tag"]
```

## 15. Secrets and settings

All settings are environment variables, validated at startup by `src/settings.ts`, one schema per start command, and listed in [`.env.example`](../.env.example) with defaults. Each part sees only its own secrets: the background jobs never get the Website's sign-in or session secrets. Google Secret Manager is not used.

| Secret                    | production (Website) | jobs | Used by                                      |
| ------------------------- | :------------------: | :--: | -------------------------------------------- |
| `DATABASE_URL`            |          ✓           |  ✓   | Every part                                   |
| `GOOGLE_CLIENT_ID`        |          ✓           |      | Website: Google sign-in                      |
| `GOOGLE_CLIENT_SECRET`    |          ✓           |      | Website: Google sign-in                      |
| `SESSION_SECRET`          |          ✓           |      | Website: signs the session cookie            |
| `ADMIN_EMAIL`             |          ✓           |      | Website: who the Admin is                    |
| `TELEGRAM_WEBHOOK_SECRET` |          ✓           |      | Website: proves a webhook call is Telegram's |
| `YOUTUBE_API_KEY`         |          ✓           |  ✓   | Website and Video Finder                     |
| `TELEGRAM_BOT_TOKEN`      |          ✓           |  ✓   | Website and Digest Sender                    |
| `GEMINI_API_KEY`          |                      |  ✓   | Summary Writer                               |
| `ADMIN_TELEGRAM_CHAT_ID`  |                      |  ✓   | Failure alerts from the workflows            |

The `production` environment also holds plain variables that tell the deploy workflow where to go: `GCP_PROJECT_ID`, `GCP_REGION`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_DEPLOY_SERVICE_ACCOUNT`, `GCP_ARTIFACT_REPOSITORY`, `CLOUD_RUN_SERVICE`. Settings, like migrations, are only ever added; removing or renaming one takes a later release (ADR 0005).

## 16. Logs, alerts and keeping schedules alive

The repo is public, so workflow logs are public. The background jobs write to the log only through a safe logger that accepts counts, durations, outcomes and kinds of error, never emails, Telegram details, or Channel or Video IDs. Full error text goes to the run and Attempt records, which the Admin reads on the Statistics page.

```mermaid
flowchart LR
    job["Scheduled job run"] --> safe["Safe logger"] --> log["Public workflow log<br/>counts, durations, outcomes"]
    job --> runs[("Run and Attempt records<br/>full error text")]
    runs --> stats["Statistics page<br/>(Admin only)<br/>red when 2 scheduled runs in a row missed"]
    job -- "if: failure()" --> alert["Telegram message with the run link<br/>to ADMIN_TELEGRAM_CHAT_ID<br/>(works even if the database is down)"]
    keep["Keepalive workflow<br/>at least weekly"] -- "re-enables every scheduled workflow<br/>through GitHub's API" --> job

    classDef planned stroke-dasharray: 5 5
    class job,safe,runs,stats,alert,keep planned
```

GitHub switches off scheduled workflows in a public repo after 60 days without activity, and `main` only changes through PRs, so a keepalive workflow re-enables them instead of committing. Cloud Run's own logs are private to the Google Cloud project.

## 17. Working locally and testing

Tests run against a real Postgres in Docker, never mocks or PGlite, because the claiming logic needs two connections at once. Vitest's global setup starts one Postgres container, migrates a template database once, and each test file gets its own copy, which takes a fraction of a second.

```mermaid
flowchart TB
    subgraph laptop["Your machine (Node 22 + Docker)"]
        check["npm run check<br/>= typecheck + lint + format + tests"]
        subgraph vitest["Vitest"]
            gs["global-setup.ts<br/>start Postgres container<br/>migrate a template database"]
            f1["test file A<br/>db fixture: own copy"]
            f2["test file B<br/>db fixture: own copy"]
            fakes["Fakes for YouTube, Gemini, Telegram,<br/>Google sign-in, clock<br/>replaying recorded responses"]:::planned
        end
        pgc[("Testcontainers Postgres")]
        img["docker build + docker run<br/>with .env"]
    end

    check --> vitest
    gs --> pgc
    f1 -- "CREATE DATABASE … TEMPLATE" --> pgc
    f2 -- "CREATE DATABASE … TEMPLATE" --> pgc
    f1 -.-> fakes
    f2 -.-> fakes

    classDef planned stroke-dasharray: 5 5
```

Tests drive the app through two seams only: a part's entry point (one run, or one in-process request to the Hono app) and the adapters to the outside world. Nothing inside the process is mocked. To run the real image locally, follow the commands in the [README](../README.md#development).

## 18. Where to read next

- [`README.md`](../README.md): what the app does and how to run it.
- [`GLOSSARY.md`](../GLOSSARY.md): the domain words. Use them exactly, in code and in tickets.
- [`docs/adr/`](adr/): why it is built this way. Read the ADRs for an area before changing it.
- Issue #3, "Spec: YouTube Digest v1": the full requirements; issues #5–#20 are the tickets that build them.
- [`AGENTS.md`](../AGENTS.md): commands, workflow rules and the skills-driven flow for AI agents (and a good summary for humans).
