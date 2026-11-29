#!/usr/bin/env bash
# Merges the newest upstream desktop release into `main` of the fork and pushes it. The push starts
# .github/workflows/fork-release.yml, which builds and publishes the fork release.
#
# It merges release tags, not upstream `main`: `main` can hold a database migration that upstream
# still changes before its release.
#
# Run it in a clean clone of the fork whose `origin` can push workflow files. The token of a GitHub
# Actions run cannot: nearly every upstream release changes .github/workflows.
#
# Usage: fork/sync-upstream.sh [--dry-run]
# Prints one last line: "up-to-date <tag>", "merged <tag> <commit>" or "conflict <tag>".
# Exit code: 0 for up to date or merged, 3 for a merge conflict (the merge is undone), 1 for an error.
set -euo pipefail

UPSTREAM_URL=https://github.com/nightly-labs/openbot.git
UPSTREAM_RELEASES=https://github.com/nightly-labs/openbot/releases
BRANCH=main

fail() {
  echo "$*" >&2
  exit 1
}

dry_run=0
[ "${1:-}" != --dry-run ] || dry_run=1

cd "$(dirname "$0")/.."
[ -z "$(git status --porcelain)" ] || fail "The clone has changes that are not committed. Sync needs a clean clone."
[ "$(git rev-parse --abbrev-ref HEAD)" = "$BRANCH" ] || fail "The clone is not on $BRANCH."

# The release that GitHub marks as latest is the newest desktop release that upstream published.
latest=$(curl --fail --silent --show-error --location --retry 3 --head --output /dev/null \
  --write-out '%{url_effective}' "$UPSTREAM_RELEASES/latest")
tag=${latest##*/}
[[ $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "Upstream's latest release has no valid tag: $latest"

git fetch --quiet origin "$BRANCH"
git merge --quiet --ff-only "origin/$BRANCH" || fail "The clone has commits that origin/$BRANCH does not have."
git fetch --quiet --no-tags "$UPSTREAM_URL" "refs/tags/$tag:refs/upstream-release/$tag"
commit=$(git rev-parse "refs/upstream-release/$tag^{commit}")

if git merge-base --is-ancestor "$commit" HEAD; then
  echo "up-to-date $tag"
  exit 0
fi
if [ "$dry_run" -eq 1 ]; then
  echo "would-merge $tag"
  exit 0
fi

# The merge stops before its commit. Upstream's own workflows do not run in this fork, so its files
# in .github/workflows are deleted here. A change to one of them upstream is then a conflict
# ("deleted by us"), and a new one arrives with the merge: both are removed again before the commit.
git merge --no-commit --no-ff "$commit" >/dev/null 2>&1 || true
git rev-parse --verify --quiet MERGE_HEAD >/dev/null || fail "The merge of $tag did not start."
while read -r workflow; do
  case $workflow in
    "" | .github/workflows/fork-*) ;;
    *) git rm --quiet --force -- "$workflow" ;;
  esac
done < <(git ls-files -- .github/workflows | sort -u)
conflicts=$(git diff --name-only --diff-filter=U)
if [ -n "$conflicts" ]; then
  echo "These files conflict:" >&2
  echo "$conflicts" >&2
  git merge --abort
  echo "conflict $tag"
  exit 3
fi
git commit --quiet --no-edit -m "Merge upstream $tag"
git push --quiet origin "$BRANCH"
echo "merged $tag $(git rev-parse HEAD)"
