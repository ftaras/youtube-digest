#!/usr/bin/env bash
# Picks the commit a rollback returns to: the newest successful deploy that
# is older than the commit production runs. Run it in a checkout with the
# full history.
#
# A chosen SHA, full or short, must pass the same rules: older than
# production's commit, and deployed successfully, so it is known to work.
#
# LIVE_SHA is the `commit-sha` label on the revision serving traffic, as the
# deploy reads it. Reads the commits of successful deploys on stdin, one a
# line, newest first. Prints the commit it picks, in full, on stdout, and
# nothing else there.
#
# Usage: scripts/pick-rollback-target.sh LIVE_SHA [SHA] <successful-deploys
set -euo pipefail

if (($# < 1 || $# > 2)); then
  echo "Usage: $0 LIVE_SHA [SHA] <successful-deploys" >&2
  exit 2
fi
live_sha="$1" requested="${2:-}"

# Only Google's placeholder, which the first deploy replaces, has no label.
if [[ -z "$live_sha" ]]; then
  echo "Production's revision has no commit-sha label, so it runs no deploy of ours to roll back from. Stopped; production unchanged." >&2
  exit 1
fi
if ! git cat-file -e "$live_sha^{commit}" 2>/dev/null; then
  echo "Production runs $live_sha, which isn't in this checkout's history, so it can't tell which deploys are older. Stopped; production unchanged." >&2
  exit 1
fi

if [[ -n "$requested" ]]; then
  full=$(git rev-parse --verify --quiet "$requested^{commit}") || {
    echo "$requested isn't a commit in this checkout's history. Stopped; production unchanged." >&2
    exit 1
  }
  requested="$full"
  if [[ "$requested" == "$live_sha" ]] || ! git merge-base --is-ancestor "$requested" "$live_sha"; then
    echo "$requested isn't older than $live_sha, which production runs: a rollback only goes back. Stopped; production unchanged." >&2
    exit 1
  fi
fi

while read -r sha; do
  [[ -z "$requested" || "$sha" == "$requested" ]] || continue
  if [[ "$sha" != "$live_sha" ]] && git merge-base --is-ancestor "$sha" "$live_sha"; then
    echo "$sha"
    exit 0
  fi
done
if [[ -n "$requested" ]]; then
  echo "$requested never deployed successfully, so it isn't known to work. Stopped; production unchanged." >&2
  exit 1
fi
echo "No successful deploy is older than $live_sha, which production runs, so there is nothing to roll back to. Stopped; production unchanged." >&2
exit 1
