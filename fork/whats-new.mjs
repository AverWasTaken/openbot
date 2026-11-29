#!/usr/bin/env node
// Adds the "What's new" entry of a fork release to the release notes that the app ships with.
// It runs in the build only (fork/whats-new.sh); the result is never committed. See fork/README.md.
//
// The app shows the entries whose version is above the version it ran before and at most its own
// version. A fork version such as 0.81.2004 is far above upstream's 0.81.2, so without an entry of
// its own a fork release shows nothing, also when it brings a new upstream release.
//
// The entry holds:
// - our own changes: the changelog.d fragments given as arguments, and
// - upstream's notes of each upstream release that this fork release is the first to bring. Those
//   upstream entries are then taken out of the list, so nothing shows twice.
//
// Usage: node fork/whats-new.mjs <fork version> <upstream version> [<previous fork version>] -- [fragment ...]
import { readFileSync, writeFileSync } from "node:fs";

const NOTES = "src/renderer/src/features/updates/whats-new-releases.json";
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const TYPES = ["added", "changed", "fixed"];
const HEADINGS = { added: "added", fixed: "fixed", security: "fixed" };

function fail(message) {
  console.error(message);
  process.exit(1);
}

function compare(left, right) {
  const a = left.split(".").map(Number);
  const b = right.split(".").map(Number);
  for (let index = 0; index < 3; index += 1) if (a[index] !== b[index]) return a[index] - b[index];
  return 0;
}

// 0.81.2003 is a fork build of upstream 0.81.1 (fork/next-version.sh).
function upstreamOf(version) {
  const [major, minor, patch] = version.split(".").map(Number);
  return patch < 1000 ? version : `${major}.${minor}.${Math.floor(patch / 1000) - 1}`;
}

export function parseFragment(text) {
  const groups = { added: [], changed: [], fixed: [] };
  let type = null;
  let item = null;
  for (const line of text.split(/\r?\n/)) {
    const heading = /^#{2,3}\s+(\S+)/.exec(line);
    if (heading) {
      type = HEADINGS[heading[1].toLowerCase()] ?? "changed";
      item = null;
    } else if (type && /^[-*]\s+/.test(line)) {
      item = groups[type].push(line.replace(/^[-*]\s+/, "").trim()) - 1;
    } else if (type && item !== null && line.trim()) {
      groups[type][item] += ` ${line.trim()}`;
    } else if (!line.trim()) {
      item = null;
    }
  }
  return groups;
}

const separator = process.argv.indexOf("--");
const [version, upstream, previous = ""] = process.argv.slice(2, separator === -1 ? undefined : separator);
const fragments = separator === -1 ? [] : process.argv.slice(separator + 1);
if (!VERSION.test(version ?? "") || !VERSION.test(upstream ?? "") || (previous && !VERSION.test(previous)))
  fail("usage: node fork/whats-new.mjs <fork version> <upstream version> [<previous fork version>] -- [fragment ...]");

let releases;
try {
  releases = JSON.parse(readFileSync(NOTES, "utf8"));
} catch {
  fail(`Upstream moved ${NOTES}. Update fork/whats-new.mjs.`);
}
if (!Array.isArray(releases) || releases.some((release) => !VERSION.test(release?.version ?? "")))
  fail(`${NOTES} has another format now. Update fork/whats-new.mjs.`);

const groups = { added: [], changed: [], fixed: [] };
for (const fragment of fragments) {
  const parsed = parseFragment(readFileSync(fragment, "utf8"));
  for (const type of TYPES) groups[type].push(...parsed[type]);
}
const own = TYPES.reduce((count, type) => count + groups[type].length, 0);

// With no previous fork release, this is a first install: it brings only the upstream release it is built from.
const after = previous ? upstreamOf(previous) : null;
const brought = releases
  .filter((release) =>
    after === null
      ? release.version === upstream
      : compare(release.version, after) > 0 && compare(release.version, upstream) <= 0,
  )
  .sort((left, right) => compare(right.version, left.version));
const notices = [];
for (const release of brought) {
  for (const notice of release.notices ?? []) if (!notices.includes(notice)) notices.push(notice);
  for (const group of release.groups ?? []) if (TYPES.includes(group.type)) groups[group.type].push(...group.items);
}

const entry = {
  version,
  date: new Date().toISOString().slice(0, 10),
  notices,
  groups: TYPES.filter((type) => groups[type].length > 0).map((type) => ({ type, items: groups[type] })),
};
if (entry.groups.length === 0 && notices.length === 0) {
  console.log(`OpenBot ${version} has no release notes: no new changelog.d fragment and no new upstream release.`);
  process.exit(0);
}
const folded = new Set(brought.map((release) => release.version));
const next = [entry, ...releases.filter((release) => !folded.has(release.version))];
writeFileSync(NOTES, `${JSON.stringify(next, null, 2)}\n`);
console.log(
  `What's new in OpenBot ${version}: ${own} of our changes` +
    (brought.length ? `, and upstream ${brought.map((release) => release.version).join(", ")}.` : "."),
);
