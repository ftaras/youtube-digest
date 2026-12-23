#!/usr/bin/env bash
# Moves the `production` tag to SHA's image in Google's registry and on
# ghcr.io (ADR 0004), trying each up to 3 times. The deploy runs it after
# traffic has moved; the rollback (#10) is to run it too.
#
# Needs AR_IMAGE and GHCR_IMAGE (image names without a tag) and docker signed
# in to both registries.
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

# Pushes the SHA's manifest again under the tag, so the tag points at the
# same digest, without pulling the image; --prefer-index=false stops buildx
# wrapping it in a new index. Not `gcloud artifacts docker tags add`: moving
# an existing tag that way deletes it first, which the deploy account's
# Artifact Registry Writer role may not do.
move() {
  retry docker buildx imagetools create --prefer-index=false --tag "$1:production" "$1:$sha"
}

# Google's registry first: its cleanup rule keeps the image tagged
# production, so it can't delete the image Cloud Run serves.
move "$AR_IMAGE"
move "$GHCR_IMAGE"
echo "production now tags $sha in Google's registry and on ghcr.io."
