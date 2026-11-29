#!/usr/bin/env bash
# Writes the "What's new" entry of this fork release into the checkout, for the build only.
# Our own changes are the changelog.d fragments that this release adds since the previous fork
# release. See fork/whats-new.mjs and fork/README.md.
#
# Usage: fork/whats-new.sh <fork version> <upstream version> [<previous fork version>]
set -euo pipefail

fail() {
  echo "$*" >&2
  exit 1
}

version=${1:-}
upstream=${2:-}
previous=${3:-}
[ -n "$version" ] && [ -n "$upstream" ] || fail "usage: $0 <fork version> <upstream version> [<previous fork version>]"

cd "$(dirname "$0")/.."

fragments=()
if [ -n "$previous" ]; then
  [[ $previous =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "The previous version must be X.Y.Z."
  # A build checkout has one commit. The tag's commit is enough to compare the two trees.
  git rev-parse --verify --quiet "refs/tags/v$previous^{commit}" >/dev/null ||
    git fetch --quiet --depth=1 origin "refs/tags/v$previous:refs/tags/v$previous"
  while read -r fragment; do
    case $fragment in
      "" | changelog.d/README.md) ;;
      *.md) fragments+=("$fragment") ;;
    esac
  done < <(git diff --name-only --diff-filter=A "v$previous" HEAD -- changelog.d)
else
  for fragment in changelog.d/*.md; do
    [ -f "$fragment" ] && [ "$fragment" != changelog.d/README.md ] && fragments+=("$fragment")
  done
fi

node fork/whats-new.mjs "$version" "$upstream" ${previous:+"$previous"} -- ${fragments[@]+"${fragments[@]}"}
