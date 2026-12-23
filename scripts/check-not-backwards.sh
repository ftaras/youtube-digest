#!/usr/bin/env bash
# Stops a deploy that would move production back to an older commit: once a
# deploy holds the queue, production may already run a newer one, as GitHub
# doesn't promise queue order and an old run can be re-run. Only the rollback
# may go back. Run it in a checkout with the full history.
#
# LIVE_IMAGE is the image Cloud Run serves now. Ours are tagged with their
# commit SHA (ADR 0004); Google's placeholder, which the first deploy
# replaces, has no SHA, so anything may replace it.
#
# Usage: scripts/check-not-backwards.sh LIVE_IMAGE SHA
set -euo pipefail

if (($# != 2)); then
  echo "Usage: $0 LIVE_IMAGE SHA" >&2
  exit 2
fi
image="$1" sha="$2"
live="${image##*:}"
if [[ "$image" != *:* || ! "$live" =~ ^[0-9a-f]{40}$ ]]; then
  echo "Production runs $image, which isn't one of our commits: nothing to compare."
  exit 0
fi
if [[ "$sha" == "$live" ]]; then
  echo "Production already runs $sha: deploying it again, with today's settings."
  exit 0
fi
if ! git cat-file -e "$live^{commit}" 2>/dev/null; then
  echo "Production runs $live, which isn't in this checkout's history, so it can't tell whether $sha is older. Stopped; production unchanged." >&2
  exit 1
fi
if git merge-base --is-ancestor "$sha" "$live"; then
  echo "Production already runs $live, which is newer than $sha. Stopped; production unchanged. Only the rollback moves production back." >&2
  exit 1
fi
echo "$sha isn't older than $live, which production runs now."
