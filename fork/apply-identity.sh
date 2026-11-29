#!/usr/bin/env bash
# Makes a checkout build as this fork: updates come from the fork's GitHub Releases and the build
# gets the fork version. It runs in the build only (.github/workflows/fork-release.yml); the result
# is never committed, so a merge from upstream cannot conflict with it. See fork/README.md.
#
# Usage: fork/apply-identity.sh <owner>/<repository> <version>
set -euo pipefail

UPSTREAM=nightly-labs/openbot

fail() {
  echo "$*" >&2
  exit 1
}

slug=${1:-}
version=${2:-}
[[ $slug =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || fail "usage: $0 <owner>/<repository> <version>"
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "The version must be X.Y.Z."
[ "$slug" != "$UPSTREAM" ] || fail "This is the upstream repository. Nothing to change."
owner=${slug%%/*}
repository=${slug##*/}

cd "$(dirname "$0")/.."

releases="github.com/$UPSTREAM/releases"
install_script="https://raw.githubusercontent.com/$UPSTREAM/main/scripts/install-server.sh"
fork_install_script="https://github.com/$slug/releases/latest/download/install-server.sh"

# The files that the desktop app, the server and the server install read their updates from.
required=(
  src/main/download-url.ts
  src/main/host-release-service.ts
  scripts/hosting/openbot-hosted-update
  scripts/install-server.sh
  packages/contracts/src/hosted-servers.ts
)
for file in "${required[@]}"; do
  [ -f "$file" ] || fail "Upstream moved $file. Update fork/apply-identity.sh."
  grep -qF -e "$releases" -e "$install_script" "$file" ||
    fail "$file has no upstream release address any more. Update fork/apply-identity.sh."
done

mapfile -t files < <(grep -rlF -e "$releases" -e "$install_script" \
  src packages/contracts packages/i18n scripts/hosting scripts/install-server.sh)
for file in "${files[@]}"; do
  sed -i \
    -e "s|$install_script|$fork_install_script|g" \
    -e "s|$releases|github.com/$slug/releases|g" \
    "$file"
done

# The publish block of electron-builder becomes resources/app-update.yml, which electron-updater reads.
grep -qx "  owner: ${UPSTREAM%%/*}" electron-builder.yml || fail "electron-builder.yml has no upstream publish owner."
grep -qx "  repo: ${UPSTREAM##*/}" electron-builder.yml || fail "electron-builder.yml has no upstream publish repo."
sed -i \
  -e "s|^  owner: ${UPSTREAM%%/*}\$|  owner: $owner|" \
  -e "s|^  repo: ${UPSTREAM##*/}\$|  repo: $repository|" \
  electron-builder.yml

grep -qE '^  "version": "[0-9]+\.[0-9]+\.[0-9]+",$' package.json || fail "package.json has no plain version line."
sed -i -E "0,/^  \"version\": \"[0-9]+\.[0-9]+\.[0-9]+\",\$/s//  \"version\": \"$version\",/" package.json

for file in "${required[@]}"; do
  ! grep -qF -e "$releases" -e "$install_script" "$file" || fail "$file still has an upstream release address."
done
grep -qx "  \"version\": \"$version\"," package.json || fail "package.json did not get version $version."

echo "This checkout now builds OpenBot $version with updates from https://github.com/$slug/releases."
echo "Changed files:"
printf '  %s\n' "${files[@]}" electron-builder.yml package.json
