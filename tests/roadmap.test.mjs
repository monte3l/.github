// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// The ROADMAP.md check behind the `roadmap: sections` baseline item.
// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SECTIONS, roadmapEntries, roadmapProblems } from "../bin/lib/roadmap.mjs";

const CLI = new URL("../bin/lib/roadmap.mjs", import.meta.url).pathname;

/** A ROADMAP that follows the policy, with the headings in the repositories' own wording. */
const good = (reviewed = "2026-11-01") =>
  `---\nreviewed: ${reviewed}\n---\n\n# Roadmap\n\n## Now: the 1.x series\n\nx\n\n## Next 12 months\n\nx\n\n## Known limits\n\nx\n\n## Unverified\n\nx\n\n## What this project will not do\n\nx\n`;

test("a ROADMAP as the policy says has no problems", () => {
  assert.deepEqual(roadmapProblems(good(), { today: "2026-11-20" }), []);
});

test("a heading matches by prefix, so a qualified heading is the same section", () => {
  assert.deepEqual(roadmapProblems(good().replace("## Now: the 1.x series", "## Now"), {}), []);
  assert.deepEqual(roadmapProblems(good().replace("## Now: the 1.x series", "## Now the road to 1.0"), {}), []);
});

test("a prefix must end at a word, so Nowhere is not Now", () => {
  const problems = roadmapProblems(good().replace("## Now: the 1.x series", "## Nowhere"), {});
  assert.deepEqual(problems, ["no `## Now` section"]);
});

test("each missing section is named", () => {
  const text = good().replace("## Known limits\n\nx\n\n", "").replace("## Unverified\n\nx\n\n", "");
  assert.deepEqual(roadmapProblems(text, {}), ["no `## Known limits` section", "no `## Unverified` section"]);
});

test("sections out of order are reported once, not as missing", () => {
  const text = good().replace("## Known limits\n\nx\n\n## Unverified\n\nx\n\n", "## Unverified\n\nx\n\n## Known limits\n\nx\n\n");
  const problems = roadmapProblems(text, {});
  assert.equal(problems.length, 1);
  assert.match(problems[0], /Unverified.*out of order|Known limits.*out of order/);
});

test("a heading in a fenced code block is an example, not a section", () => {
  const text = good().replace("## Known limits\n\nx\n\n", "```md\n## Known limits\n```\n\n");
  assert.deepEqual(roadmapProblems(text, {}), ["no `## Known limits` section"]);
});

test("a deeper heading is not a section", () => {
  const text = good().replace("## Unverified", "### Unverified");
  assert.deepEqual(roadmapProblems(text, {}), ["no `## Unverified` section"]);
});

test("frontmatter is required", () => {
  const text = good().replace(/^---\nreviewed: [^\n]*\n---\n\n/, "");
  assert.match(roadmapProblems(text, {})[0], /^no frontmatter/);
});

test("a frontmatter block without reviewed, or with an impossible date, is reported", () => {
  assert.deepEqual(roadmapProblems(good().replace("reviewed: 2026-11-01", "title: x"), {}), ["frontmatter has no `reviewed:` date"]);
  assert.match(roadmapProblems(good("2026-02-30"), {})[0], /not a real YYYY-MM-DD date/);
  assert.match(roadmapProblems(good("yesterday"), {})[0], /not a real YYYY-MM-DD date/);
});

test("a date that has not happened is reported only when today is known", () => {
  assert.match(roadmapProblems(good("2027-01-01"), { today: "2026-11-20" })[0], /has not happened yet/);
  assert.deepEqual(roadmapProblems(good("2027-01-01"), {}), []);
});

test("age is not judged here: the release re-read is the only check", () => {
  assert.deepEqual(roadmapProblems(good("2020-01-01"), { today: "2026-11-20" }), []);
});

test("CRLF line endings read the same as LF", () => {
  assert.deepEqual(roadmapProblems(good().replace(/\n/g, "\r\n"), {}), []);
});

test("the section list is the one the policy documents", () => {
  assert.deepEqual(SECTIONS, ["Now", "Next 12 months", "Known limits", "Unverified", "What this project will not do"]);
});

/** A ROADMAP with one entry of each shape the parser reads. */
const withEntries = `---
reviewed: 2026-11-01
---

# Roadmap

Intro bullet-free prose.

- Not an entry: it is before the first section.

## Now

- **Ship the parser.** Tracked in #12 and monte3l/m3l-design#7, see also [the pull](https://github.com/monte3l/.github/pull/30).
  A continuation line that mentions #12 again.
- Plain bullet with no bold lead. A second sentence.

## Next 12 months

- **Put the sandbox behind managed settings.** No date, and no issue yet. See [policy](blueprint/README.md#1-intro).

## Known limits

\`\`\`md
- **Inside a fence** is an example, not an entry.
\`\`\`

- **Counts only.** Because the repository is public.

## Unverified

| Claim | Source | Date |
| ----- | ------ | ---- |
| Terrazzo reads the resolver | the guide, #10 | 2026-11-30 |
| Publisher name is free | nobody tried | revisit: 2027-02-01 |

- **Dated bullet.** checked: 2026-10-01, revisit: 2027-01-09.

## What this project will not do

- **Block a merge on a finding.**
`;

test("each bullet and table row is an entry, and the header row and fenced example are not", () => {
  const entries = roadmapEntries(withEntries);
  assert.deepEqual(
    entries.map((entry) => entry.id),
    [
      "now/ship-the-parser",
      "now/plain-bullet-with-no-bold-lead",
      "next-12-months/put-the-sandbox-behind-managed-settings",
      "known-limits/counts-only",
      "unverified/terrazzo-reads-the-resolver",
      "unverified/publisher-name-is-free",
      "unverified/dated-bullet",
      "what-this-project-will-not-do/block-a-merge-on-a-finding",
    ],
  );
});

test("an entry knows its section, title and line", () => {
  const [first] = roadmapEntries(withEntries);
  assert.equal(first.section, "Now");
  assert.equal(first.title, "Ship the parser");
  assert.equal(withEntries.split("\n")[first.line - 1].startsWith("- **Ship the parser.**"), true);
});

test("issue references are read in all three forms, once each, from the continuation lines too", () => {
  const [first] = roadmapEntries(withEntries);
  assert.deepEqual(first.issues, [
    { repo: null, number: 12 },
    { repo: "monte3l/m3l-design", number: 7 },
    { repo: "monte3l/.github", number: 30 },
  ]);
});

test("a link anchor is not an issue reference", () => {
  const entry = roadmapEntries(withEntries).find((item) => item.title.startsWith("Put the sandbox"));
  assert.deepEqual(entry.issues, []);
});

test("checked and revisit come from the keys, or from a table cell that is only a date", () => {
  const byTitle = Object.fromEntries(roadmapEntries(withEntries).map((entry) => [entry.title, entry]));
  assert.equal(byTitle["Terrazzo reads the resolver"].checked, "2026-11-30");
  assert.equal(byTitle["Publisher name is free"].revisit, "2027-02-01");
  assert.equal(byTitle["Publisher name is free"].checked, null);
  assert.equal(byTitle["Dated bullet"].checked, "2026-10-01");
  assert.equal(byTitle["Dated bullet"].revisit, "2027-01-09");
});

test("the entries of a good file leave the policy check clean", () => {
  assert.deepEqual(roadmapProblems(withEntries, { today: "2026-11-20" }), []);
});

test("a ## heading the policy does not name ends the section for entries", () => {
  const text = good().replace("## Known limits\n\nx", "## Detail\n\n- **Not an entry.**\n\n## Known limits\n\n- **An entry.**");
  const titles = roadmapEntries(text).map((entry) => entry.title);
  assert.deepEqual(titles, ["An entry"]);
});

test("a deeper heading stays inside its section, so its bullets are that section's entries", () => {
  const text = good().replace("## Known limits\n\nx", "## Known limits\n\n### Detail\n\n- **Under a subheading.**");
  assert.deepEqual(roadmapEntries(text).map((entry) => [entry.section, entry.title]), [["Known limits", "Under a subheading"]]);
});

test("markup is dropped from a title but an underscore inside a name is kept", () => {
  const text = good().replace("## Unverified\n\nx", "## Unverified\n\n- **A `claude plugin eval` case cannot seed CLAUDE_PLUGIN_DATA.** x");
  assert.equal(roadmapEntries(text)[0].title, "A claude plugin eval case cannot seed CLAUDE_PLUGIN_DATA");
});

test("a numbered item is an entry, so a plan written in order is followed like a bulleted one", () => {
  const text = good().replace("## Next 12 months\n\nx", "## Next 12 months\n\n1. **First.** Do this, #7.\n2) **Second.** Then that.\n   A continuation line.\n10. **Tenth.** Last.");
  const next = roadmapEntries(text).filter((entry) => entry.section === "Next 12 months");
  assert.deepEqual(next.map((entry) => entry.title), ["First", "Second", "Tenth"]);
  assert.deepEqual(next[0].issues, [{ repo: null, number: 7 }]);
});

test("a number that is not a list marker is not an entry", () => {
  const text = good().replace("## Next 12 months\n\nx", "## Next 12 months\n\n2026 was a year.\n3.14 is pi.\n1.5x faster.");
  assert.deepEqual(roadmapEntries(text).filter((entry) => entry.section === "Next 12 months"), []);
});

test("prose paragraphs are not entries, so a Now written as prose has none", () => {
  const text = good().replace("## Now: the 1.x series\n\nx", "## Now: the 1.x series\n\nThe API is frozen. Nothing else is under way.");
  assert.deepEqual(roadmapEntries(text).filter((entry) => entry.section === "Now"), []);
});

test("two entries with one title in a section are reported", () => {
  const text = good().replace("## Known limits\n\nx", "## Known limits\n\n- **Same.** One.\n- **Same.** Two.");
  const problems = roadmapProblems(text, {});
  assert.equal(problems.length, 1);
  assert.match(problems[0], /share the title "Same"/);
});

test("the same title in two sections is not a duplicate", () => {
  const text = good().replace("## Now: the 1.x series\n\nx", "## Now\n\n- **Same.**").replace("## Known limits\n\nx", "## Known limits\n\n- **Same.**");
  assert.deepEqual(roadmapProblems(text, {}), []);
});

test("a malformed checked or revisit date is reported with its line", () => {
  const text = good().replace("## Unverified\n\nx", "## Unverified\n\n- **Claim.** checked: 2026-02-30, revisit: 2027-13-01");
  const problems = roadmapProblems(text, {});
  assert.equal(problems.length, 2);
  assert.match(problems[0], /line \d+: `checked: 2026-02-30` is not a real/);
  assert.match(problems[1], /`revisit: 2027-13-01`/);
});

test("quoting the syntax, or a sentence with the word, is not a malformed date", () => {
  const text = good().replace(
    "## Unverified\n\nx",
    "## Unverified\n\n- **Syntax.** Write `checked: YYYY-MM-DD` after a claim.\n- **Prose.** It was checked: the guide says so.",
  );
  assert.deepEqual(roadmapProblems(text, {}), []);
});

test("two long titles that differ only after 60 characters are two entries", () => {
  const stem = "A very long title that goes on and on and on past sixty characters";
  const text = good().replace("## Known limits\n\nx", `## Known limits\n\n- **${stem} one.**\n- **${stem} two.**`);
  assert.deepEqual(roadmapProblems(text, {}), []);
});

test("CRLF line endings give the same entries", () => {
  assert.deepEqual(roadmapEntries(withEntries.replace(/\n/g, "\r\n")), roadmapEntries(withEntries));
});

test("the command prints the entries as JSON with --entries", () => {
  const run = spawnSync(process.execPath, [CLI, "--entries"], { input: withEntries, encoding: "utf8" });
  assert.equal(run.status, 0);
  assert.equal(JSON.parse(run.stdout).length, 8);
});

test("this repository's own ROADMAP reads: every section has entries and the policy check is clean", () => {
  const text = readFileSync(new URL("../ROADMAP.md", import.meta.url), "utf8");
  assert.deepEqual(roadmapProblems(text, {}), []);
  const sections = new Set(roadmapEntries(text).map((entry) => entry.section));
  assert.deepEqual([...sections], SECTIONS);
});

test("the command exits 0 for a good file and prints nothing", () => {
  const run = spawnSync(process.execPath, [CLI, "--today", "2026-11-20"], { input: good(), encoding: "utf8" });
  assert.equal(run.status, 0);
  assert.equal(run.stdout, "");
});

test("the command exits 1 and prints each problem", () => {
  const run = spawnSync(process.execPath, [CLI], { input: "# Roadmap\n", encoding: "utf8" });
  assert.equal(run.status, 1);
  assert.equal(run.stdout.trim().split("\n").length, 1 + SECTIONS.length);
});

test("the command exits 2 on a bad argument, and never 3", () => {
  for (const args of [["--nope"], ["--today"], ["--today", "not-a-date"]]) {
    const run = spawnSync(process.execPath, [CLI, ...args], { input: good(), encoding: "utf8" });
    assert.equal(run.status, 2, args.join(" "));
  }
});
