# Every part ships as one container image, and the Website runs on Cloud Run

The Website, Video Finder, Summary Writer and Digest Sender are one container image, configured only through environment variables, with all state in Postgres. Each part has its own start command: the image's default command starts the Website, and each workflow runs its part's command, which does its work and exits. Only the deploy and rollback steps know where the Website is hosted. The Website runs on Google Cloud Run, used purely as a container host: it is free at our scale, stops when idle, and wakes in a second or two.

## Considered Options

- **Vercel**: free, with a preview site for every PR, but it builds from source instead of running our image, so the Website would ship differently from every other part.
- **Fly.io**: runs containers, but has no free allowance any more (from cents to a few dollars a month).
- **Render's free plan**: takes about a minute to wake after 15 idle minutes, which almost every visit to the Website would hit.
- **Google-specific services** such as Identity-Aware Proxy or Secret Manager: left out to keep the host swappable (see ADR 0001).

## Consequences

- Cloud Run needs a billing account with a card. A budget alert and a cap on instances keep the risk small.
- Moving to another host means rewriting the deploy and rollback steps, and registering the new address as the Google sign-in redirect and the Telegram webhook (`scripts/setup.sh` does both).
- The image must stay small, because every job run downloads it onto a fresh runner.
