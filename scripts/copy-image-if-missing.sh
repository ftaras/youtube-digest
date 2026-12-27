#!/usr/bin/env bash
# Makes sure Google's registry has SHA's image, for the rollback to start on
# Cloud Run: its cleanup rule keeps only the newest images and the one tagged
# production, while ghcr.io keeps every image (ADR 0004). So when Google's
# registry no longer has it, copies it from ghcr.io.
#
# Needs AR_IMAGE and GHCR_IMAGE (image names without a tag) and docker signed
# in to both registries.
#
# Usage: scripts/copy-image-if-missing.sh SHA
set -euo pipefail

if (($# != 1)); then
  echo "Usage: $0 SHA" >&2
  exit 2
fi
sha="$1"

# Any failure to read it counts as missing: if Google's registry is
# unreachable, the copy below fails too.
if docker buildx imagetools inspect "$AR_IMAGE:$sha" >/dev/null 2>&1; then
  echo "Google's registry already has $AR_IMAGE:$sha."
  exit 0
fi
echo "Google's registry no longer has $AR_IMAGE:$sha, so it is copied from ghcr.io."

# Copies the manifest and its layers as they are, so the copy keeps the
# digest; --prefer-index=false stops buildx wrapping it in a new index.
docker buildx imagetools create --prefer-index=false --tag "$AR_IMAGE:$sha" "$GHCR_IMAGE:$sha" || {
  echo "Couldn't copy the image for $sha to Google's registry: ghcr.io may not have it, or either registry refused, as above. Stopped; production unchanged." >&2
  exit 1
}
echo "Copied $GHCR_IMAGE:$sha to Google's registry."
