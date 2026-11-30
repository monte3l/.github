// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// bin/project-sync.mjs against a stub `gh`, so no call leaves the machine.
// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

const SCRIPT = path.join(import.meta.dirname, "..", "bin", "project-sync.mjs");

// The stub answers what `gh` would print, keyed on the call or the GraphQL text.
// Every mutation is appended to STUB_LOG as one JSON line.
const STUB = `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
const fx = JSON.parse(fs.readFileSync(process.env.STUB_FIXTURE, "utf8"));
const log = (o) => fs.appendFileSync(process.env.STUB_LOG, JSON.stringify(o) + "\\n");
const fail = process.env.STUB_FAIL;
const joined = args.join(" ");
const die = () => { console.error("HTTP 404 (https://api.github.com/repos/monte3l/alpha/issues?state=open)"); process.exit(1); };
if (fail && joined.includes(fail)) die();
if (process.env.STUB_FAIL_502 && joined.includes(process.env.STUB_FAIL_502)) { console.error("gh: Bad Gateway (HTTP 502) repos/monte3l/alpha/contents/docs/ROADMAP.md"); process.exit(1); }
if (args[0] === "repo") { console.log(JSON.stringify(fx.repos.map((name) => ({ name })))); process.exit(0); }
if (args[0] === "api" && /\\/contents\\//.test(args[1])) {
  const m = /repos\\/monte3l\\/([^/]+)\\/contents\\/(.+)$/.exec(args[1]);
  const text = (fx.roadmaps ?? {})[m[1] + "/" + m[2]];
  if (text === undefined) { console.error("gh: Not Found (HTTP 404)"); process.exit(1); }
  console.log(Buffer.from(text).toString("base64"));
  process.exit(0);
}
if (args[0] === "api" && args[1] === "--paginate") {
  const m = /repos\\/monte3l\\/([^/]+)\\/(issues|releases)/.exec(args[2]);
  for (const row of (fx[m[2]][m[1]] ?? [])) console.log(JSON.stringify(row));
  process.exit(0);
}
const { query, variables } = JSON.parse(fs.readFileSync(0, "utf8"));
if (fail && query.includes(fail)) die();
const out = (data) => console.log(JSON.stringify({ data }));
if (query.includes("mutation")) {
  const op = /\\{\\s*(\\w+)\\(/.exec(query)[1];
  log({ op, input: variables.input });
  if (op === "addProjectV2ItemById") return out({ addProjectV2ItemById: { item: { id: "ITEM_NEW" } } });
  if (op === "addProjectV2DraftIssue") return out({ addProjectV2DraftIssue: { projectItem: { id: "DRAFT_NEW" } } });
  return out({ [op]: {} });
}
if (query.includes("items(first")) return out({ organization: { projectV2: { items: { pageInfo: { hasNextPage: false }, nodes: fx.items } } } });
if (query.includes("discussions(first")) return out({ repository: { discussions: { pageInfo: { hasNextPage: false }, nodes: fx.discussions } } });
return out({ organization: { projectV2: process.env.STUB_NO_PROJECT ? null : { id: "PVT_1", fields: { nodes: fx.fields } } } });
`;

const NOW = "2026-11-27T12:00:00Z";
const FIXTURE = {
  repos: ["alpha", "beta"],
  fields: [
    { id: "F_status", name: "Status", options: [{ id: "S_backlog", name: "Backlog" }, { id: "S_done", name: "Done" }] },
    { id: "F_kind", name: "Kind", options: [{ id: "K_idea", name: "Idea discussion" }, { id: "K_rel", name: "Release" }] },
    { id: "F_source", name: "Source" },
  ],
  items: [
    { id: "ITEM_a1", content: { id: "I_a1", state: "OPEN" }, status: { name: "Backlog" } },
    { id: "ITEM_b1", content: { id: "I_b1", state: "OPEN" }, status: {} },
    { id: "ITEM_old", content: { id: "I_old", state: "CLOSED" }, status: {} },
    { id: "ITEM_idea2", content: {}, source: { text: "https://example.test/d2" }, kind: { name: "Idea discussion" }, status: { name: "Backlog" } },
    { id: "ITEM_rel0", content: {}, source: { text: "https://example.test/rel-existing" }, kind: { name: "Release" }, status: { name: "Done" } },
  ],
  discussions: [
    { title: "Idea one", url: "https://example.test/d1", closed: false, category: { slug: "ideas" } },
    { title: "Idea two", url: "https://example.test/d2", closed: true, category: { slug: "ideas" } },
    { title: "A question", url: "https://example.test/q1", closed: false, category: { slug: "q-a" } },
  ],
  issues: {
    alpha: [
      { node_id: "I_a1" },
      { node_id: "I_a2" },
      { node_id: "P_a3", pull_request: {} },
    ],
    beta: [{ node_id: "I_b1" }],
  },
  releases: {
    alpha: [
      { tag_name: "v1.0.0", html_url: "https://example.test/rel-new", draft: false, prerelease: false, published_at: "2026-11-20T00:00:00Z" },
      { tag_name: "v1.0.0-rc.1", html_url: "https://example.test/rel-pre", draft: false, prerelease: true, published_at: "2026-11-20T00:00:00Z" },
      { tag_name: "v0.9.0", html_url: "https://example.test/rel-old", draft: false, prerelease: false, published_at: "2026-09-01T00:00:00Z" },
      { tag_name: "v1.1.0", html_url: "https://example.test/rel-draft", draft: true, prerelease: false, published_at: null },
      { tag_name: "v0.99.0", html_url: "https://example.test/rel-existing", draft: false, prerelease: false, published_at: "2026-11-10T00:00:00Z" },
    ],
  },
};

function run(args = [], env = {}, fixture = FIXTURE) {
  const dir = mkdtempSync(path.join(tmpdir(), "sync-"));
  writeFileSync(path.join(dir, "gh"), STUB);
  chmodSync(path.join(dir, "gh"), 0o755);
  const log = path.join(dir, "log");
  const fx = path.join(dir, "fixture.json");
  const registry = path.join(dir, "projects.json");
  writeFileSync(log, "");
  writeFileSync(fx, JSON.stringify(fixture));
  writeFileSync(registry, JSON.stringify(fixture.registry ?? []));
  const result = spawnSync("node", [SCRIPT, ...args], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, OWNER: "monte3l", PROJECT: "5", NOW, STUB_LOG: log, STUB_FIXTURE: fx, PROJECTS_FILE: registry, ...env },
  });
  const calls = readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  return { ...result, calls, ops: (op) => calls.filter((c) => c.op === op).map((c) => c.input) };
}

test("it adds the open issues and pull requests that are not on the Project, bot or not", () => {
  const r = run();
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.ops("addProjectV2ItemById").map((i) => i.contentId), ["I_a2", "P_a3"]);
});

test("a newly added item gets Backlog, and one with no Status gets Backlog or Done by its state", () => {
  const r = run();
  const set = r.ops("updateProjectV2ItemFieldValue").filter((i) => i.fieldId === "F_status");
  assert.ok(set.some((i) => i.itemId === "ITEM_NEW" && i.value.singleSelectOptionId === "S_backlog"));
  assert.ok(set.some((i) => i.itemId === "ITEM_b1" && i.value.singleSelectOptionId === "S_backlog"), "an open item without Status");
  assert.ok(set.some((i) => i.itemId === "ITEM_old" && i.value.singleSelectOptionId === "S_done"), "a closed item without Status");
});

test("an open Ideas discussion becomes one draft, once; other categories are ignored", () => {
  const r = run();
  const drafts = r.ops("addProjectV2DraftIssue").map((i) => i.title);
  assert.ok(drafts.includes("Idea one"));
  assert.ok(!drafts.includes("A question"));
  const again = run([], {}, { ...FIXTURE, items: [...FIXTURE.items, { id: "ITEM_idea1", content: {}, source: { text: "https://example.test/d1" }, kind: { name: "Idea discussion" }, status: { name: "Backlog" } }] });
  assert.ok(!again.ops("addProjectV2DraftIssue").map((i) => i.title).includes("Idea one"), "matched by Source, not added twice");
});

test("a mirrored idea whose discussion is no longer open is set to Done", () => {
  const r = run();
  const set = r.ops("updateProjectV2ItemFieldValue");
  assert.ok(set.some((i) => i.itemId === "ITEM_idea2" && i.fieldId === "F_status" && i.value.singleSelectOptionId === "S_done"));
});

test("only a recent stable release is mirrored, as Done, and never twice", () => {
  const r = run();
  const drafts = r.ops("addProjectV2DraftIssue").map((i) => i.title);
  assert.ok(drafts.includes("alpha v1.0.0"));
  for (const skipped of ["v1.0.0-rc.1", "v0.9.0", "v1.1.0", "v0.99.0"]) {
    assert.ok(!drafts.some((t) => t.includes(skipped)), `${skipped} is not mirrored`);
  }
  const set = r.ops("updateProjectV2ItemFieldValue");
  assert.ok(set.some((i) => i.itemId === "DRAFT_NEW" && i.fieldId === "F_kind" && i.value.singleSelectOptionId === "K_rel"));
});

test("the output is counts only: no repository, title or URL", () => {
  const r = run();
  assert.equal(r.stdout.trim(), "3 open issues, 1 open pull requests, 1 open ideas, 2 recent releases, roadmap entries skipped (run project-config.mjs) in 2 repositories: 4 added, 3 updated");
  assert.ok(!/alpha|beta|example\.test|Idea one/.test(r.stdout + r.stderr));
});

test("--dry-run writes nothing and says so", () => {
  const r = run(["--dry-run"]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.calls, []);
  assert.match(r.stdout, /would be added/);
});

test("a Project that cannot be read is exit 3, and nothing is written", () => {
  const r = run([], { STUB_NO_PROJECT: "1" });
  assert.equal(r.status, 3);
  assert.deepEqual(r.calls, []);
});

test("a Project without the Kind and Source fields is exit 3 and nothing is written", () => {
  const r = run([], {}, { ...FIXTURE, fields: FIXTURE.fields.slice(0, 1) });
  assert.equal(r.status, 3);
  assert.deepEqual(r.calls, []);
});

test("a failed listing is exit 3, never read as nothing to do", () => {
  assert.equal(run([], { STUB_FAIL: "repo" }).status, 3);
  assert.equal(run([], { STUB_FAIL: "issues?state" }).status, 3);
  assert.equal(run([], { STUB_FAIL: "releases?per_page" }).status, 3);
  assert.equal(run([], { STUB_FAIL: "discussions(first" }).status, 3);
});

test("a failed call leaks no repository name, URL or gh error text into the public log", () => {
  for (const fail of ["repo", "issues?state", "releases?per_page", "discussions(first", "addProjectV2ItemById"]) {
    const r = run([], { STUB_FAIL: fail });
    assert.equal(r.status, 3, fail);
    assert.ok(!/alpha|beta|example\.test|api\.github\.com|HTTP 404/.test(r.stdout + r.stderr), `${fail}: ${r.stderr}`);
  }
});

test("a missing gh is exit 2, a usage-class error, not a failed call", () => {
  const r = spawnSync(process.execPath, [SCRIPT], { encoding: "utf8", env: { ...process.env, PATH: "/nonexistent", OWNER: "monte3l", PROJECT: "5" } });
  assert.equal(r.status, 2, r.stderr);
});

test("a failed write is exit 3", () => {
  assert.equal(run([], { STUB_FAIL: "addProjectV2ItemById" }).status, 3);
  assert.equal(run([], { STUB_FAIL: "addProjectV2DraftIssue" }).status, 3);
});

test("usage errors are exit 2, and never 3", () => {
  assert.equal(run(["--nope"]).status, 2);
  assert.equal(run(["--dry-run", "extra"]).status, 2);
  assert.equal(run([], { PROJECT: "five" }).status, 2);
  assert.equal(run([], { PROJECT: "" }).status, 2);
  assert.equal(run([], { OWNER: "" }).status, 2);
});

// ---- the roadmap mirror --------------------------------------------------------------------------------------

const ROADMAP = `---
reviewed: 2026-11-01
---

# Roadmap

## Now

- **Linked plan.** Tracked in #5.
- **Standing duty.** ongoing: true

## Next 12 months

- **Direction.** No issue yet.

## Known limits

- **A limit.** Accepted. revisit: 2027-02-01

## Unverified

- **A claim.** checked: 2026-10-01

## What this project will not do

- **A non-goal.** Because.
`;
const SRC = "https://github.com/monte3l/alpha/blob/main/docs/ROADMAP.md";
const sectionOption = (name) => ({ id: `SEC_${name.split(" ")[0].toLowerCase()}`, name });
// The Project after project-config.mjs --apply: the Roadmap Kind option, and the Section and Due fields.
const MIRRORED_FIELDS = [
  FIXTURE.fields[0],
  { id: "F_kind", name: "Kind", options: [...FIXTURE.fields[1].options, { id: "K_road", name: "Roadmap" }] },
  FIXTURE.fields[2],
  { id: "F_section", name: "Section", options: ["Now", "Next 12 months", "Known limits", "Unverified", "What this project will not do"].map(sectionOption) },
  { id: "F_due", name: "Due" },
];
const WITH_MIRROR = {
  ...FIXTURE,
  fields: MIRRORED_FIELDS,
  registry: [{ repo: "alpha", roadmap: "docs/ROADMAP.md" }, { repo: "beta" }, { repo: "gamma" }],
  roadmaps: { "alpha/docs/ROADMAP.md": ROADMAP },
};
const entryItem = (title, over = {}) => ({ id: `ITEM_${title}`, content: {}, source: { text: `${SRC}#${title}` }, kind: { name: "Roadmap" }, status: { name: "Backlog" }, ...over });
const sets = (r) => r.ops("updateProjectV2ItemFieldValue");
const drafts = (r) => r.ops("addProjectV2DraftIssue").map((i) => i.title).filter((t) => t.startsWith("alpha: "));

test("each ROADMAP entry that links no issue becomes one draft, with its Kind, Section, Source, Status and Due", () => {
  const r = run([], {}, WITH_MIRROR);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(drafts(r).sort(), ["alpha: A claim", "alpha: A limit", "alpha: A non-goal", "alpha: Direction", "alpha: Standing duty"]);
  // The entry that links an issue is not mirrored: the issue is already on the Project.
  assert.ok(!drafts(r).includes("alpha: Linked plan"));
  const claim = sets(r).filter((i) => i.fieldId === "F_source" && i.value.text === `${SRC}#unverified/a-claim`);
  assert.equal(claim.length, 1, "the Source is the file's URL with the entry's id");
  assert.ok(sets(r).some((i) => i.fieldId === "F_kind" && i.value.singleSelectOptionId === "K_road"));
  assert.ok(sets(r).some((i) => i.fieldId === "F_section" && i.value.singleSelectOptionId === "SEC_unverified"));
  assert.ok(sets(r).some((i) => i.fieldId === "F_status" && i.value.singleSelectOptionId === "S_backlog"));
});

test("Due is the revisit date, or the day an unverified claim goes 90 days without a check, and absent otherwise", () => {
  const dues = sets(run([], {}, WITH_MIRROR)).filter((i) => i.fieldId === "F_due").map((i) => i.value.date).sort();
  assert.deepEqual(dues, ["2026-12-30", "2027-02-01"], "the claim (2026-10-01 + 90 days) and the limit's revisit date, and no other entry");
});

test("an entry already on the Project is not added again", () => {
  const items = [...FIXTURE.items, entryItem("now/standing-duty"), entryItem("next-12-months/direction")];
  const r = run([], {}, { ...WITH_MIRROR, items });
  assert.ok(!drafts(r).includes("alpha: Standing duty") && !drafts(r).includes("alpha: Direction"));
  assert.equal(drafts(r).length, 3);
});

test("an entry that is gone, or that now links an issue, is set to Done, and never deleted", () => {
  const items = [...FIXTURE.items, entryItem("now/removed-entry"), entryItem("now/linked-plan")];
  const r = run([], {}, { ...WITH_MIRROR, items });
  const done = sets(r).filter((i) => i.fieldId === "F_status" && i.value.singleSelectOptionId === "S_done").map((i) => i.itemId);
  assert.ok(done.includes("ITEM_now/removed-entry"), "gone from the file");
  assert.ok(done.includes("ITEM_now/linked-plan"), "the issue is the item now");
  assert.deepEqual(r.calls.filter((c) => /delete|archive/i.test(c.op)), []);
});

test("an entry that comes back is Backlog again, and an item already Done stays Done while it is gone", () => {
  const items = [...FIXTURE.items, entryItem("now/standing-duty", { status: { name: "Done" } }), entryItem("now/removed-entry", { status: { name: "Done" } })];
  const r = run([], {}, { ...WITH_MIRROR, items });
  const status = sets(r).filter((i) => i.fieldId === "F_status");
  assert.ok(status.some((i) => i.itemId === "ITEM_now/standing-duty" && i.value.singleSelectOptionId === "S_backlog"));
  assert.ok(!status.some((i) => i.itemId === "ITEM_now/removed-entry"), "no write for what is already Done");
});

test("Due follows the file: changed, set, and cleared", () => {
  const items = [
    ...FIXTURE.items,
    entryItem("known-limits/a-limit", { due: { date: "2026-01-01" } }), // moved to 2027-02-01
    entryItem("unverified/a-claim", { due: { date: "2026-12-30" } }), // unchanged
    entryItem("now/standing-duty", { due: { date: "2026-05-05" } }), // the file has no date now
  ];
  const r = run([], {}, { ...WITH_MIRROR, items });
  const due = sets(r).filter((i) => i.fieldId === "F_due" && i.itemId.startsWith("ITEM_"));
  assert.deepEqual(due.map((i) => [i.itemId, i.value.date]), [["ITEM_known-limits/a-limit", "2027-02-01"]]);
  const cleared = r.ops("clearProjectV2ItemFieldValue");
  assert.deepEqual(cleared.map((i) => [i.itemId, i.fieldId]), [["ITEM_now/standing-duty", "F_due"]]);
});

test("only a registered repository's ROADMAP is read, from the path it is registered with", () => {
  const r = run([], {}, { ...WITH_MIRROR, roadmaps: { ...WITH_MIRROR.roadmaps, "beta/ROADMAP.md": ROADMAP.replace("Standing duty", "Beta duty"), "unregistered/ROADMAP.md": ROADMAP } });
  const titles = r.ops("addProjectV2DraftIssue").map((i) => i.title);
  assert.ok(titles.includes("beta: Beta duty"), "beta is registered with no path: ROADMAP.md");
  assert.ok(!titles.some((t) => t.startsWith("unregistered")));
});

test("a registered repository with no ROADMAP has no entries, which sets its mirrored ones to Done", () => {
  const items = [...FIXTURE.items, { ...entryItem("now/x"), source: { text: "https://github.com/monte3l/gamma/blob/main/ROADMAP.md#now/x" } }];
  const r = run([], {}, { ...WITH_MIRROR, items });
  assert.ok(sets(r).some((i) => i.itemId === "ITEM_now/x" && i.fieldId === "F_status" && i.value.singleSelectOptionId === "S_done"));
});

test("a ROADMAP that cannot be read is exit 3 before anything is written, never a mass Done", () => {
  const items = [...FIXTURE.items, entryItem("now/standing-duty")];
  const r = run([], { STUB_FAIL_502: "contents" }, { ...WITH_MIRROR, items });
  assert.equal(r.status, 3);
  assert.deepEqual(r.calls, [], "the issues are not added either: every read comes first");
  assert.ok(!/alpha|502|ROADMAP|Bad Gateway/.test(r.stdout + r.stderr), r.stderr);
});

test("a ROADMAP that comes back empty (the API sends no content for a file over 1 MB) is exit 3, not an empty roadmap", () => {
  const items = [...FIXTURE.items, entryItem("now/standing-duty")];
  const r = run([], {}, { ...WITH_MIRROR, items, roadmaps: { "alpha/docs/ROADMAP.md": "" } });
  assert.equal(r.status, 3);
  assert.deepEqual(r.calls, [], "no entry is set to Done");
});

test("without the Roadmap option and the Section and Due fields the mirror is skipped and says so, and nothing fails", () => {
  const noRoadmapOption = [MIRRORED_FIELDS[0], FIXTURE.fields[1], FIXTURE.fields[2], MIRRORED_FIELDS[3], MIRRORED_FIELDS[4]];
  for (const fields of [FIXTURE.fields, MIRRORED_FIELDS.filter((f) => f.name !== "Due"), MIRRORED_FIELDS.filter((f) => f.name !== "Section"), noRoadmapOption]) {
    const r = run([], {}, { ...WITH_MIRROR, fields });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /roadmap entries skipped \(run project-config\.mjs\)/);
    assert.deepEqual(drafts(r), []);
  }
});

test("the roadmap output is counts only, and --dry-run writes nothing", () => {
  const r = run([], {}, WITH_MIRROR);
  assert.match(r.stdout, /, 5 roadmap entries in 2 repositories:/);
  assert.ok(!/alpha|beta|github\.com|Standing duty|ROADMAP/.test(r.stdout + r.stderr), r.stdout);
  const dry = run(["--dry-run"], {}, WITH_MIRROR);
  assert.deepEqual(dry.calls, []);
  assert.match(dry.stdout, /5 roadmap entries/);
});

test("two entries with one title are one item", () => {
  const twice = ROADMAP.replace("- **Direction.** No issue yet.", "- **Direction.** No issue yet.\n- **Direction.** Again.");
  const r = run([], {}, { ...WITH_MIRROR, roadmaps: { "alpha/docs/ROADMAP.md": twice } });
  assert.equal(drafts(r).filter((t) => t === "alpha: Direction").length, 1);
  assert.match(r.stdout, /, 5 roadmap entries/);
});
