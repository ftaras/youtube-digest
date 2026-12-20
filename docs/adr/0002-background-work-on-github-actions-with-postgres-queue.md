# Background work runs as GitHub Actions workflows, with Postgres as the queue

The Video Finder, the Summary Writer and the Digest Sender run as separate scheduled GitHub Actions workflows, each on its own schedule set in its workflow (the Digest Sender's is the Digest schedule), not on the Website's host. They coordinate only through Postgres, where each Video's status (New, Processing, Done, Error, Skipped) is the queue. This keeps background work free (the repo is public) and independent of where the Website runs, and lets any number of interchangeable Summary Writers (the queue's workers), including future ones on other machines, claim Videos from the same queue.

## Considered Options

- **Scheduler inside an always-on app, guarded by a database lock**: exact timing and private logs, but it needs a host that never sleeps (a few dollars a month) and keeps the free-tier database awake.
- **The host's own scheduler** (for example Cloud Run Jobs with Cloud Scheduler): exact timing, but set up differently on every host.
- **Starting the Summary Writer after each Video Finder run**: new Videos would get their Summary sooner, but the two parts would be linked outside the database, and Summary Writers on other machines can't be started that way.
- **A separate Digest schedule setting with its own time zone, checked by an hourly Digest Sender**: keeps local time all year and catches a dropped run within the hour, but needs a "due" rule, a record of every Digest round and a cron library. We chose one schedule, the Digest Sender's own.
- **pg-boss**: it would keep a second job status next to the Video status Users see, its retry counter conflicts with our Attempt rules, and it migrates its own tables outside our migrations, which ADR 0005 can't allow. Claiming the next Video is one `SELECT … FOR UPDATE SKIP LOCKED`.

## Consequences

- Scheduled runs can start late or be dropped: a Digest can arrive late, a dropped Digest Sender run means no Digest until its next run, and a Retry waits for the next Summary Writer run.
- Changing when Digests go out means editing the Digest Sender's workflow through a PR, not changing a setting.
- GitHub reads schedules in UTC, so the local time a Digest arrives shifts by an hour when summer time starts and ends. We accept that.
- Workflow logs in a public repo are public, so they show only counts, durations, outcomes and kinds of error: never emails, Telegram details, or Channel or Video IDs or URLs, which would reveal Subscriptions. Error details are stored with the run in the database and read on the Statistics page, not in GitHub.
- GitHub disables scheduled workflows in public repos after 60 days without activity. A keepalive workflow re-enables them through GitHub's API. It can't be a commit, because `main` only changes through PRs. GitHub doesn't promise that re-enabling resets the clock, so if that changes, the workflows stop silently: a run that never starts can't send a failure alert, and the only sign is the Statistics page showing no recent runs.
- GitHub's concurrency setting only stops two runs of the same workflow from overlapping, and only on GitHub. Summary Writers must still claim each Video atomically in the database, because Summary Writers on other machines run outside GitHub's control.
- The edge cases a queue library would have handled (atomic claiming, stuck-Video recovery, Attempt counting) are our code. They are covered by integration tests against a real Postgres, not mocks or PGlite, whose single connection can't run two claims at once. That includes "two Summary Writers claim at once" and "a stuck Video goes back to New".
