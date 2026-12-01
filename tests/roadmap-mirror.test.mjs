// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// Which ROADMAP entries the Project sync mirrors, and how each is written (bin/lib/roadmap-mirror.mjs). The sync
// itself is tested in project-sync.test.mjs.
// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { test } from "node:test";
import { STALE_DAYS } from "../bin/lib/roadmap-parity.mjs";
import { roadmapPaths } from "../bin/lib/roadmap.mjs";
import { addDays, dueDate, mirrorEntries } from "../bin/lib/roadmap-mirror.mjs";

const roadmap = (sections = {}) => {
  const body = { Now: "x", "Next 12 months": "x", "Known limits": "x", Unverified: "x", "What this project will not do": "x", ...sections };
  return `---\nreviewed: 2026-11-01\n---\n\n# Roadmap\n\n${Object.entries(body).map(([name, text]) => `## ${name}\n\n${text}\n`).join("\n")}`;
};
const mirror = (text, extra = {}) => mirrorEntries({ owner: "monte3l", repo: "m3l-x", path: "ROADMAP.md", text, ...extra });

test("addDays crosses months and years, and never depends on the time zone", () => {
  assert.equal(addDays("2026-10-01", 90), "2026-12-30");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addDays("2026-03-29", 1), "2026-03-30"); // a daylight-saving date in Europe
});

test("an entry that links an issue is not mirrored, and one that links nothing is", () => {
  const text = roadmap({ Now: "- **Linked.** #12\n- **Unlinked.** nothing\n- **Other repository.** monte3l/m3l-y#3" });
  assert.deepEqual(mirror(text).map((m) => m.title), ["m3l-x: Unlinked"]);
});

test("an entry that names a tracker item is not mirrored either: it is already followed in the tracker", () => {
  const text = roadmap({ Now: "- **Tracked.** tracker: M3L-12\n- **Linked.** #12\n- **Unlinked.** nothing\n- **Prose.** the tracker: what it holds" });
  assert.deepEqual(mirror(text).map((m) => m.title), ["m3l-x: Unlinked", "m3l-x: Prose"]);
});

test("the item's identity is the file's URL with the entry's id, so it survives a line moving", () => {
  const [one] = mirror(roadmap({ "Known limits": "- **A limit.** why" }));
  assert.equal(one.source, "https://github.com/monte3l/m3l-x/blob/main/ROADMAP.md#known-limits/a-limit");
  assert.equal(one.file, "https://github.com/monte3l/m3l-x/blob/main/ROADMAP.md");
  const moved = mirror(`${roadmap({ "Known limits": "- **A limit.** why" })}\n`.replace("## Now", "Some new prose.\n\n## Now"));
  assert.equal(moved[0].source, one.source);
});

test("the section is the entry's, and the path is where the ROADMAP was found", () => {
  const [one] = mirror(roadmap({ Unverified: "- **A claim.** checked: 2026-11-01" }), { path: "docs/ROADMAP.md" });
  assert.equal(one.section, "Unverified");
  assert.match(one.source, /\/blob\/main\/docs\/ROADMAP\.md#unverified\/a-claim$/);
});

test("Due is revisit, or checked plus the parity check's limit for a claim, and nothing for the rest", () => {
  assert.equal(dueDate({ section: "Known limits", checked: null, revisit: "2027-02-01" }), "2027-02-01");
  assert.equal(dueDate({ section: "Unverified", checked: "2026-10-01", revisit: null }), addDays("2026-10-01", STALE_DAYS));
  assert.equal(dueDate({ section: "Unverified", checked: "2026-10-01", revisit: "2026-12-01" }), "2026-12-01", "revisit wins");
  assert.equal(dueDate({ section: "Unverified", checked: null, revisit: null }), null);
  assert.equal(dueDate({ section: "Known limits", checked: "2026-10-01", revisit: null }), null, "only a claim goes stale");
  assert.equal(dueDate({ section: "Unverified", checked: "2026-10-01", revisit: null }, 30), "2026-10-31", "the limit is a parameter");
});

test("the paths a ROADMAP may be at: the registered one first, then the two the baseline looks at, once each", () => {
  assert.deepEqual(roadmapPaths({}), ["ROADMAP.md", "docs/ROADMAP.md"]);
  assert.deepEqual(roadmapPaths({ roadmap: "docs/ROADMAP.md" }), ["docs/ROADMAP.md", "ROADMAP.md"]);
});
