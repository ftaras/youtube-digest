#!/usr/bin/env bash
# Waits until URL/health answers 200 with status ok and exactly VERSION, asking
# up to ATTEMPTS times, SECONDS_BETWEEN apart. Prints every answer it gets, so
# a failure shows what came back instead. CI's smoke test and the deploy run
# it (ADR 0006); the rollback (#10) is to run it too.
#
# Usage: scripts/wait-for-version.sh URL VERSION ATTEMPTS SECONDS_BETWEEN
set -euo pipefail

if (($# != 4)); then
  echo "Usage: $0 URL VERSION ATTEMPTS SECONDS_BETWEEN" >&2
  exit 2
fi
url="$1" version="$2" attempts="$3" pause="$4"
expected="{\"status\":\"ok\",\"version\":\"$version\"}"

echo "Waiting for $url/health to report version $version"
for ((attempt = 1; attempt <= attempts; attempt++)); do
  # Generous for one request: the database alone may take 5 seconds, and a
  # new Cloud Run instance must start first.
  answer=$(curl --silent --show-error --max-time 30 --write-out '\n%{http_code}' "$url/health" 2>&1 || true)
  code="${answer##*$'\n'}"
  body="${answer%$'\n'*}"
  if [[ "$code" == 200 && "$body" == "$expected" ]]; then
    echo "Attempt $attempt/$attempts: $body"
    exit 0
  fi
  # One line per attempt, cut short in case an error page comes back.
  echo "Attempt $attempt/$attempts: HTTP ${code:-none}: $(tr -s '[:space:]' ' ' <<<"$body" | cut -c1-200)"
  ((attempt < attempts)) && sleep "$pause"
done
echo "$url/health never reported version $version with status ok." >&2
exit 1
