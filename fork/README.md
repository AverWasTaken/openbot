# This fork

`AverWasTaken/openbot` is a fork of [`nightly-labs/openbot`](https://github.com/nightly-labs/openbot).
It stays compatible with the official apps: same account service, same protocol, same app ID and
data folder. A fork build differs from the official build in two things only:

- It updates itself from the GitHub Releases of this fork, not of upstream.
- It is not code-signed.

So a fork server works with the official desktop, phone and web apps, and the fork desktop app works
with official servers.

## How it is kept

| Part | File | Job |
| --- | --- | --- |
| Identity | `fork/apply-identity.sh` | In the build only, points the updaters at this fork and sets the fork version. Nothing of it is committed, so upstream merges do not conflict with it. |
| Version | `fork/next-version.sh` | Upstream `X.Y.Z` builds as `X.Y.N`, `N = (Z + 1) * 1000 + revision`. Upstream 0.81.1 gives 0.81.2000, 0.81.2001, ... |
| Release | `.github/workflows/fork-release.yml` | Each push to `main` builds the Linux AppImage and the Windows installer and publishes them as a release of this fork. |
| Sync | `fork/sync-upstream.sh` | Merges the newest upstream release tag into `main` and pushes. It runs each night from the OpenBot routine of the `OpenBot Fork` channel. |

## Branches

- `main` is what ships: upstream's newest release plus the changes that Jacob released. Each push
  to `main` publishes a release that hp and the Windows app install by themselves, so nobody
  pushes to `main` on their own. The nightly sync is the one exception.
- `dev` holds our changes that wait for the next release. Pull requests target `dev`. The nightly
  sync merges `main` into `dev`, so a conflict with upstream shows early.
- A release of our changes: Jacob says so, then Leo merges `dev` into `main`.

Keep our own changes small and in their own files where possible, so that the nightly merge stays
clean. `package.json` keeps the upstream version.

Upstream's own workflows do not run here: their files in `.github/workflows` are deleted in this
fork, and the sync deletes them again when a merge brings a new or changed one. Only `fork-*.yml`
files stay.

## Install

- Server (Ubuntu): `curl -fsSL https://github.com/AverWasTaken/openbot/releases/latest/download/install-server.sh | sudo bash`
- Windows: run `OpenBot-<version>-x64.exe` from the [latest release](https://github.com/AverWasTaken/openbot/releases/latest).
  Windows SmartScreen warns once, because the installer is not signed. It installs over the official
  app and keeps its data.

To go back to the official build, install the official release over it. The official updater does
not replace a fork build by itself, because the fork version is the higher one.

## License

Upstream's license applies: PolyForm Noncommercial 1.0.0 (`LICENSE`, `NOTICE`).
