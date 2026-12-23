#!/usr/bin/env bash
# Moves the `production` tag to SHA's image in Google's registry and on
# ghcr.io (ADR 0004), trying each up to 3 times. The deploy runs it after
# traffic has moved; the rollback (#10) is to run it too.
#
# Needs AR_IMAGE and GHCR_IMAGE (image names without a tag), gcloud signed in
# and docker signed in to ghcr.io.
#
# Usage: scripts/move-production-tags.sh SHA
set -euo pipefail

if (($# != 1)); then
  echo "Usage: $0 SHA" >&2
  exit 2
fi
sha="$1"

retry() {
  local attempt
  for attempt in 1 2 3; do
    "$@" && return 0
    if ((attempt < 3)); then
      echo "Failed; trying again in 10 seconds." >&2
      sleep 10
    fi
  done
  return 1
}

# Google's registry first: its cleanup rule keeps the image tagged
# production, so it can't delete the image Cloud Run serves.
retry gcloud artifacts docker tags add "$AR_IMAGE:$sha" "$AR_IMAGE:production" --quiet
# Points the tag at the same manifest, without pulling the image.
retry docker buildx imagetools create --tag "$GHCR_IMAGE:production" "$GHCR_IMAGE:$sha"
echo "production now tags $sha in Google's registry and on ghcr.io."
