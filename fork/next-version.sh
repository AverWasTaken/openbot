#!/usr/bin/env bash
# Prints the version of the next fork release for this checkout.
#
# A fork build of upstream X.Y.Z gets X.Y.N with N = (Z + 1) * 1000 + revision, and the revision counts
# from 0. So upstream 0.81.1 gives 0.81.2000, 0.81.2001, ...; upstream 0.81.2 gives 0.81.3000. The
# version stays a plain X.Y.Z, which the updaters need, it never equals an upstream tag, it is newer
# than the upstream release it is built from, and it is older than the fork build of the next one.
#
# Usage: fork/next-version.sh [remote]     (the remote that holds the fork tags; default origin)
set -euo pipefail

fail() {
  echo "$*" >&2
  exit 1
}

cd "$(dirname "$0")/.."
remote=${1:-origin}
base=$(sed -n -E 's/^  "version": "([0-9]+\.[0-9]+\.[0-9]+)",$/\1/p' package.json | head -n 1)
[ -n "$base" ] || fail "package.json has no plain version line."
IFS=. read -r major minor patch <<<"$base"
[ "$patch" -lt 1000 ] || fail "package.json has version $base. It must hold the upstream version."
floor=$(((patch + 1) * 1000))
highest=-1
while read -r tag; do
  number=${tag##*.}
  [[ $number =~ ^[0-9]+$ ]] || continue
  if [ "$number" -ge "$floor" ] && [ "$number" -lt $((floor + 1000)) ] && [ "$number" -gt "$highest" ]; then
    highest=$number
  fi
done < <(git ls-remote --tags --refs "$remote" "v$major.$minor.*" | sed 's|.*refs/tags/v||')
if [ "$highest" -lt 0 ]; then next=$floor; else next=$((highest + 1)); fi
[ "$next" -lt $((floor + 1000)) ] || fail "Upstream $base has 1000 fork releases already."
echo "$major.$minor.$next"
