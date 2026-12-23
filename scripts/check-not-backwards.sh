#!/usr/bin/env bash
# Stops a deploy that would move production back to an older commit: once a
# deploy holds the queue, production may already run a newer one, as GitHub
# doesn't promise queue order and an old run can be re-run. Only the rollback
# may go back. Run it in a checkout with the full history.
#
# LIVE_SHA is the `commit-sha` label every deploy puts on its revision, read
# from the revision that serves traffic; LIVE_IMAGE is that revision's image.
# Not the image name: Cloud Run may report it pinned by digest. Only Google's
# placeholder, which the first deploy replaces, may have no label.
#
# Usage: scripts/check-not-backwards.sh LIVE_SHA LIVE_IMAGE NEW_SHA
set -euo pipefail

if (($# != 3)); then
  echo "Usage: $0 LIVE_SHA LIVE_IMAGE NEW_SHA" >&2
  exit 2
fi
live_sha="$1" image="$2" new_sha="$3"
# The image the setup wizard creates the Cloud Run service with, plain or
# pinned by digest, as Cloud Run reports it.
placeholder='^us-docker\.pkg\.dev/cloudrun/container/hello(@sha256:[0-9a-f]{64})?$'

if [[ -z "$live_sha" ]]; then
  if [[ "$image" =~ $placeholder ]]; then
    echo "Production runs Google's placeholder: nothing to compare."
    exit 0
  fi
  echo "Production runs $image from a revision without a commit-sha label, so it can't tell whether $new_sha is older. Stopped; production unchanged." >&2
  exit 1
fi

if [[ "$new_sha" == "$live_sha" ]]; then
  echo "Production already runs $new_sha: deploying it again, with today's settings."
  exit 0
fi
if ! git cat-file -e "$live_sha^{commit}" 2>/dev/null; then
  echo "Production runs $live_sha, which isn't in this checkout's history, so it can't tell whether $new_sha is older. Stopped; production unchanged." >&2
  exit 1
fi
if git merge-base --is-ancestor "$new_sha" "$live_sha"; then
  echo "Production already runs $live_sha, which is newer than $new_sha. Stopped; production unchanged. Only the rollback moves production back." >&2
  exit 1
fi
echo "$new_sha isn't older than $live_sha, which production runs now ($image)."
