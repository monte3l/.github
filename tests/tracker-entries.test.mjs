// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// The list of what the private tracker should hold from the public documents (bin/lib/tracker-entries.mjs),
// then the command (bin/tracker-entries.mjs) against a stub `gh`, so nothing here talks to GitHub.
// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { UNVERIFIED_DAYS, addDays, issueItems, roadmapItems, securityItems, slug } from "../bin/lib/tracker-entries.mjs";

const root = path.join(import.meta.dirname, "..");

const ROADMAP = `---
reviewed: 2026-11-01
---

# Roadmap

## Now

- **Ship the theme.** Tracked in the private tracker. tracker: M3L-8, M3L-7

## Next 12 months

- **Publish to npm.** revisit: 2027-03-01 tracker: M3L-53
- **A plain goal.** Nothing else.

## Known limits

- **No icon glyphs.** The themes carry no icons. tracker: M3L-58
- **No 16-colour palette.** See #9.
- **Terminal width.** Not planned.

## Unverified

| Claim | Source | Checked |
| --- | --- | --- |
| The Marketplace accepts Trusted Publishing | docs | 2026-11-30 |
| A claim never checked | nowhere | |

## What this project will not do

- **Run a server.** Out of scope.
`;

const SECURITY = `# Security Policy

## Accepted risk

Prose that is not an entry.

## Accepted OpenSSF Scorecard findings

Background, not policy.

| Check | Score | Why it stays |
| --- | --- | --- |
| Branch-Protection | 8 | Two approvals are not possible. |
| \`Fuzzing\` | 0 | Nothing to fuzz. |

## Accepted: organization secrets

Text.

\`\`\`
## Accepted: inside a code block
\`\`\`
`;

test("slug and addDays are the plain helpers they look like", () => {
  assert.equal(slug("`Branch-Protection` (8)"), "branch-protection-8");
  assert.equal(addDays("2026-11-30", UNVERIFIED_DAYS), "2027-02-28");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});

test("roadmap entries become items with a category, a due date and the keys they already carry", () => {
  const items = roadmapItems(ROADMAP, "m3l-x");
  const byTitle = (title) => items.find((item) => item.title === title);

  assert.deepEqual(byTitle("Ship the theme").categories, ["roadmap"]);
  assert.deepEqual(byTitle("Ship the theme").trackers, ["M3L-8", "M3L-7"]);
  assert.equal(byTitle("Ship the theme").id, "m3l-x/now/ship-the-theme");

  // A revisit date is also the due date, and a roadmap entry stays a roadmap entry.
  assert.deepEqual(byTitle("Publish to npm").categories, ["roadmap", "revisit"]);
  assert.equal(byTitle("Publish to npm").due, "2027-03-01");
  assert.equal(byTitle("A plain goal").due, null);

  // A limit with a tracker key or a linked issue has a fix planned, so it is a known issue too.
  assert.deepEqual(byTitle("No icon glyphs").categories, ["limit", "known-issue"]);
  assert.deepEqual(byTitle("No 16-colour palette").categories, ["limit", "known-issue"]);
  assert.deepEqual(byTitle("Terminal width").categories, ["limit"]);

  // An Unverified claim is due 90 days after it was checked, and never when it was not checked.
  const checked = items.find((item) => item.title.startsWith("The Marketplace"));
  assert.deepEqual(checked.categories, ["unverified"]);
  assert.equal(checked.due, "2027-02-28");
  assert.equal(items.find((item) => item.title === "A claim never checked").due, null);
});

test("a non-goal is not followed", () => {
  const items = roadmapItems(ROADMAP, "m3l-x");
  assert.equal(items.some((item) => item.title === "Run a server"), false);
});

test("a SECURITY.md gives one item per Scorecard row and per other Accepted heading, and no example", () => {
  const items = securityItems(SECURITY, "m3l-x");
  assert.deepEqual(
    items.map((item) => item.id),
    ["m3l-x/accepted/risk", "m3l-x/scorecard/branch-protection", "m3l-x/scorecard/fuzzing", "m3l-x/accepted/organization-secrets"],
  );
  assert.equal(items[1].title, "Branch-Protection (score 8)");
  assert.equal(items[2].title, "Fuzzing (score 0)");
  assert.ok(items.every((item) => item.categories.length === 1 && item.categories[0] === "limit"));
});

test("an empty Scorecard table gives nothing", () => {
  const text = "## Accepted OpenSSF Scorecard findings\n\n| Check | Score | Why it stays |\n| --- | --- | --- |\n| None yet | | |\n";
  assert.deepEqual(securityItems(text, "m3l-x"), []);
});

test("only an open Bug, Gap or Debt is a known issue", () => {
  const items = issueItems(
    [
      { number: 1, title: "A bug", type: "Bug" },
      { number: 2, title: "A gap", type: "Gap" },
      { number: 3, title: "Some debt", type: "Debt" },
      { number: 4, title: "A feature", type: "Feature" },
      { number: 5, title: "No type", type: null },
    ],
    "m3l-x",
  );
  assert.deepEqual(
    items.map((item) => item.id),
    ["m3l-x#1", "m3l-x#2", "m3l-x#3"],
  );
});

/** A `gh` that answers the three reads the command makes, from `files`, and fails like a 404 for any other path. */
function stubGh(files, issues, { failIssues = false } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "tracker-entries-"));
  writeFileSync(path.join(dir, "issues.jsonl"), issues.map((issue) => `${JSON.stringify(issue)}\n`).join(""));
  const script = `#!/bin/sh
case "$*" in
  "--version") echo "gh version 0.0" ;;
  *"/issues?"*)
    ${failIssues ? 'echo "HTTP 500" >&2; exit 1' : `cat ${JSON.stringify(path.join(dir, "issues.jsonl"))}`} ;;
  *"/contents/"*)
    path=$(printf '%s' "$2" | sed 's|^repos/[^/]*/[^/]*/contents/||')
    case "$path" in
${Object.entries(files)
  .map(([name, text]) => `      "${name}") printf '%s' ${JSON.stringify(Buffer.from(text).toString("base64"))} ;;`)
  .join("\n")}
      *) echo "gh: Not Found (HTTP 404)" >&2; exit 1 ;;
    esac ;;
  *) echo "unexpected: $*" >&2; exit 1 ;;
esac
`;
  writeFileSync(path.join(dir, "gh"), script);
  chmodSync(path.join(dir, "gh"), 0o755);
  return dir;
}

const run = (bin, args = [], env = {}) =>
  spawnSync("node", [path.join(root, "bin", "tracker-entries.mjs"), ...args], { encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, GITHUB_ACTIONS: "", ...env } });

test("the command prints every item of a repository as JSON, and the open issues", () => {
  const bin = stubGh({ "ROADMAP.md": ROADMAP, "SECURITY.md": SECURITY }, [
    { number: 7, title: "A real bug", type: "Bug" },
    { number: 8, title: "A feature", type: "Feature" },
  ]);
  const result = run(bin, ["--repos", "m3l-themes"]);
  assert.equal(result.status, 0, result.stderr);
  const { repos } = JSON.parse(result.stdout);
  assert.equal(repos.length, 1);
  assert.deepEqual(repos[0].missing, []);
  assert.ok(repos[0].items.some((item) => item.id === "m3l-themes#7"));
  assert.ok(repos[0].items.some((item) => item.id === "m3l-themes/scorecard/fuzzing"));
  assert.equal(repos[0].items.some((item) => item.id === "m3l-themes#8"), false);
});

test("a repository with no ROADMAP or SECURITY.md is listed as missing, not an error", () => {
  const bin = stubGh({}, []);
  const result = run(bin, ["--repos", "m3l-themes"]);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).repos[0].missing, ["ROADMAP.md", "SECURITY.md"]);
});

test("a failed read stops the run with exit 3, so an empty list never means 'could not look'", () => {
  const bin = stubGh({ "ROADMAP.md": ROADMAP }, [], { failIssues: true });
  const result = run(bin, ["--repos", "m3l-themes"]);
  assert.equal(result.status, 3);
  assert.equal(result.stdout, "");
});

test("the command refuses to run in a workflow, because it prints titles", () => {
  const bin = stubGh({ "ROADMAP.md": ROADMAP }, []);
  const result = run(bin, ["--repos", "m3l-themes"], { GITHUB_ACTIONS: "true" });
  assert.equal(result.status, 2);
  assert.equal(result.stdout, "");
});

test("an unknown repository and a bad option are usage errors", () => {
  const bin = stubGh({}, []);
  assert.equal(run(bin, ["--repos", "no-such-repo"]).status, 2);
  assert.equal(run(bin, ["--nope"]).status, 2);
});
