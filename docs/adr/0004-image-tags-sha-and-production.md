# Images are tagged by commit SHA, and a moving `production` tag marks what is live

Every image built from `main` is tagged with its commit SHA, which never moves and is also the app's version (`APP_VERSION`). A separate `production` tag on ghcr.io moves only after a deploy or rollback passes its health check, and the scheduled Video Finder, Summary Writer and Digest Sender always run `production`, so they run exactly what the Website runs. There is no `latest` tag.

## Considered Options

- **`latest`**: never says which commit is live, and turns a rollback into guesswork.
- **Jobs pulling from Google's registry**: every run starts on a fresh GitHub runner and downloads the whole image; with hourly runs that is hundreds of gigabytes of egress from Google Cloud a month, far over budget. Pulls from ghcr.io inside GitHub Actions are free, so Cloud Run gets its own copy pushed to Google's registry at deploy time instead.

## Consequences

- Each image lives in two registries under the same SHA.
- Google's registry keeps only a limited number of recent images plus the live one, so storage stays small. ghcr.io keeps every image, so a rollback to an image that Google's registry no longer has first copies it back from ghcr.io.
