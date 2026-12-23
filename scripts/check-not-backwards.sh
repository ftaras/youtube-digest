#!/usr/bin/env bash
# Stops a deploy that would move production back to an older commit: once a
# deploy holds the queue, production may already run a newer one, as GitHub
# doesn't promise queue order and an old run can be re-run. Only the rollback
# may go back. Run it in a checkout with the full history.
#
# LIVE_IMAGE is the image Cloud Run serves now. Ours are tagged with their
# commit SHA (ADR 0004). Only Google's placeholder, which the first deploy
# replaces, may have none; any other image without one (a pinned digest, say)
# stops the deploy, as it can't tell what is live.
#
# Usage: scripts/check-not-backwards.sh LIVE_IMAGE SHA
set -euo pipefail

if (($# != 2)); then
  echo "Usage: $0 LIVE_IMAGE SHA" >&2
  exit 2
fi
image="$1" new_sha="$2"
# The image the setup wizard creates the Cloud Run service with.
placeholder="us-docker.pkg.dev/cloudrun/container/hello"
if [[ "$image" == "$placeholder" ]]; then
  echo "Production runs Google's placeholder: nothing to compare."
  exit 0
fi
live_sha="${image##*:}"
if [[ "$image" == *@* || ! "$live_sha" =~ ^[0-9a-f]{40}$ ]]; then
  echo "Production runs $image, which isn't tagged with a commit SHA, so it can't tell whether $new_sha is older. Stopped; production unchanged." >&2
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
echo "$new_sha isn't older than $live_sha, which production runs now."
