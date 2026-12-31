// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// What a new repository starts with, rendered as text.
// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { leftovers, renderBootstrap } from "../bin/lib/bootstrap.mjs";
import { roadmapProblems } from "../bin/lib/roadmap.mjs";
import { classify, render } from "../bin/lib/template-sync.mjs";
const root = path.resolve(import.meta.dirname, "..");
const json = (rel) => JSON.parse(readFileSync(path.join(root, rel), "utf8"));
const base = { bootstrap: json("blueprint/bootstrap.json"), projects: json("blueprint/projects.json"), designSystem: json("blueprint/design-system.json"), sync: json("blueprint/sync.json"), read: (rel) => readFileSync(path.join(root, rel), "utf8") };
const go = (extra) => renderBootstrap({ name: "m3l-plugins", ...base, ...extra });
const text0 = (rendered, to) => rendered.files.find((f) => f.to === to)?.text;

// every rendered workflow is identical to its template as the sync renders it
const out = go({ kind: "plugin", claude: true });
const project = base.projects.find((p) => p.repo === "m3l-plugins");
for (const file of out.files.filter((f) => f.to.startsWith(".github/workflows/"))) {
  const name = path.basename(file.to, ".yml");
  const rendered = render(base.read(`workflow-templates/${name}.yml`), { site: project.site, flags: [], defaultBranch: "main" });
  assert.equal(classify(file.text, rendered, []).state, "IDENTICAL", `${name} must classify IDENTICAL`);
  assert.ok(!file.text.includes("$default-branch"), `${name}: no $default-branch left`);
  assert.doesNotMatch(file.text, /PROJECT\.monte3l\.com/, `${name}: no PROJECT url left`);
}
// every `managed` template that is not conditional is written, so nothing the sync manages is missing
const written = new Set(out.files.map((f) => f.to));
for (const [name, mode] of Object.entries(base.sync.templates)) {
  const entry = base.bootstrap.templates.find((t) => t.name === name);
  if (entry && !entry.requires) assert.ok(written.has(`.github/workflows/${name}.yml`), `${name} written`);
}
// kind selects the release starter; no kind writes none
assert.ok(go({ kind: "library" }).files.find((f) => f.to === "release-please-config.json").text.includes('"node-workspace"'));
assert.ok(go({ kind: "plugin" }).files.find((f) => f.to === "release-please-config.json").text.includes('"tag-separator": "--"'));
assert.ok(!go({}).files.some((f) => f.to === "release-please-config.json" || f.to === ".github/workflows/release.yml"));
// the release placeholders that can be known are filled; the ones that cannot are reported
const rp = out.files.find((f) => f.to === "release-please-config.json").text;
assert.ok(!rp.includes("bootstrap-sha"));
assert.equal(JSON.parse(rp).signoff.startsWith("monte3l-release[bot]"), true);
assert.equal(JSON.parse(out.files.find((f) => f.to === ".release-please-manifest.json").text)["."], "0.0.0");
assert.ok(out.unfilled.some((u) => u.to === "release-please-config.json" && u.found.includes("REPLACE-WITH-PLUGIN-NAME")));
for (const f of out.files.filter((f) => f.to.endsWith(".json"))) JSON.parse(f.text);
// the name replaces its placeholder words, and nothing of ours is left unreported
assert.ok(out.files.find((f) => f.to === "REUSE.toml").text.includes('SPDX-PackageName = "m3l-plugins"'));
assert.match(out.files.find((f) => f.to === "SECURITY.md").text, /https:\/\/github\.com\/monte3l\/m3l-plugins\/security\/advisories\/new/);
assert.ok(!out.files.find((f) => f.to === "SECURITY.md").text.includes("{repo}"));
// design marker
const marker = out.files.find((f) => f.to === "design/README.md").text;
assert.match(marker, /^- \*\*Version adopted:\*\* `v\d+\.\d+\.\d+`$/m);
assert.match(marker, /^- \*\*Tier:\*\* content$/m);
// claude is conditional; verify is always written (the groundwork bootstrap replaces its placeholder, scaffolding does not)
assert.ok(!go({}).files.some((f) => f.to === ".github/workflows/claude.yml"));
assert.ok(go({ kind: "simple" }).files.some((f) => f.to === ".github/workflows/verify.yml"));
assert.deepEqual(go({ kind: "simple" }).left, [], "nothing is left out on purpose any more");
// refusals
assert.throws(() => go({ kind: "bogus" }), /is not a kind/);
assert.throws(() => go({ name: "not-a-project" }), /not in blueprint\/projects.json/);
assert.throws(() => go({ name: "../x" }), /is not a repository name/);
assert.throws(() => go({ name: "-x" }), /is not a repository name/);
assert.throws(() => go({ name: "" }), /is not a repository name/);
// the manifest keys must match the package paths: library needs a person to set both
const lib = go({ kind: "library" });
assert.ok(lib.problems.some((u) => u.to === ".release-please-manifest.json" && u.found[0].includes("must be the package paths")), "library manifest key is reported, as a problem with the render and not a placeholder");
assert.ok(!lib.unfilled.some((u) => u.to === ".release-please-manifest.json"), "...so it is not asked of the owner as a gated placeholder");
assert.deepEqual(go({ kind: "simple" }).problems, [], "simple manifest matches");
assert.deepEqual(go({ kind: "plugin" }).problems, [], "plugin manifest matches");
// public / private
const priv = go({ kind: "simple", private: true });
assert.ok(!priv.files.some((f) => f.to === ".github/workflows/scorecard.yml" || f.to === ".github/workflows/dependency-review.yml"), "private drops scorecard and dependency-review");
assert.ok(priv.files.some((f) => f.to === ".github/dependency-review-config.yml"), "the config file is still written (the baseline requires it)");
assert.ok(go({ kind: "simple" }).files.some((f) => f.to === ".github/workflows/scorecard.yml"), "public keeps scorecard");
// todo
assert.ok(go({ kind: "simple" }).todo.some((t) => t.startsWith(".github/workflows/verify.yml: replace the placeholder step")));
// The hooks are wired by a settings starter, and the documents are gated, so the one todo left is verify's
// placeholder, which the groundwork bootstrap replaces.
assert.deepEqual(go({ kind: "simple" }).todo.map((t) => t.split(":")[0]), [".github/workflows/verify.yml"], "only verify is left for a person");
const settings = JSON.parse(text0(go({ kind: "simple" }), ".claude/settings.json"));
const wired = (matcher) => settings.hooks.PreToolUse.find((entry) => entry.matcher === matcher).hooks.map((hook) => hook.command.match(/hooks\/([\w.-]+)"/)[1]);
// The other guards (secret writes, double background, shell portability, the push guard) come with the
// groundwork bootstrap, which writes and wires them itself (tracker: M3L-315).
assert.deepEqual(wired("Bash").sort(), ["guard-shared-checkout.mjs", "require-signoff.sh"], "the settings starter wires the two org hooks under Bash");
assert.deepEqual(wired("Write|Edit|NotebookEdit").sort(), ["guard-shared-checkout.mjs"], "and the one that guards a file edit");
assert.ok(settings.hooks.PreToolUse.flatMap((entry) => entry.hooks).every((hook) => hook.onFailure === "block"), "every guard fails closed");
for (const script of [...wired("Bash"), ...wired("Write|Edit|NotebookEdit")]) {
  assert.ok(out.files.some((f) => f.to === `.claude/hooks/${script}`), `${script} is written, so the entry has something to run`);
}
const text = (rendered, to) => rendered.files.find((f) => f.to === to)?.text;
// tracking starters: a new repository starts with the roadmap, with the name and today's date filled in
const dated = go({ kind: "simple", today: "2026-12-24" });
const roadmap = text(dated, "ROADMAP.md");
assert.ok(roadmap !== undefined, "ROADMAP.md is written, with or without --kind");
assert.ok(text(go({}), "ROADMAP.md") !== undefined);
assert.match(roadmap, /^reviewed: 2026-12-24$/m, "{date} is today's date");
assert.match(roadmap, /What m3l-plugins intends to do/, "{repo} is the name");
assert.ok(!/\{(repo|date)\}/.test(roadmap), "no token is left");
assert.deepEqual(roadmapProblems(roadmap, { today: "2026-12-24" }), [], "the starter passes the check the baseline runs, so a new repository starts without drift");
assert.ok(dated.unfilled.some((u) => u.to === "ROADMAP.md"), "the five sections are placeholders until the owner writes them");
// decision records and the knowledge skeleton live in the owners' private space, so nothing scaffolds them (tracker: M3L-307)
assert.deepEqual(dated.files.filter((f) => f.to.startsWith("docs/decisions/") || f.to.startsWith("knowledge/")).map((f) => f.to), [], "no decision records or knowledge skeleton are written");
// the gated documents: written by the owner before the repository exists, because they ride the first push
assert.deepEqual(dated.gated.sort(), [".claude/CLAUDE.md", "README.md", "ROADMAP.md", "SECURITY.md", "docs/design.md"], "five documents are gated: SECURITY.md joined after the first real run reported its prompts as drift");
assert.deepEqual(dated.blocking.map((entry) => entry.to).sort(), dated.gated.sort(), "all five hold a placeholder when rendered");
for (const to of ["docs/design.md", ".claude/CLAUDE.md", ".claude/settings.json"]) {
  assert.ok(text(dated, to) !== undefined, `${to} is written`);
}
assert.ok(!dated.unfilled.some((u) => u.to === ".claude/settings.json"), "the settings are finished as they are");
assert.ok(text(dated, ".claude/CLAUDE.md").includes("@docs/design.md"), "the CLAUDE.md starter imports the design document");
assert.ok(text(dated, ".claude/CLAUDE.md").split("\n").length < 60, "and stays short, as Anthropic advises (under 200 lines)");
// no CLAUDE.md at the root: a plugin repository must not have one (baseline item `plugin: root CLAUDE.md`)
assert.ok(!dated.files.some((f) => f.to === "CLAUDE.md"), "no root CLAUDE.md is written");
// what counts as a placeholder: braces outside code, over several lines, never the owner's own code
assert.deepEqual(leftovers("A {Two\nlines} here", "x.md"), ["{Two lines}"], "a placeholder may run over a line");
assert.deepEqual(leftovers("```json\n{ \"a\": 1 }\n```\nand `{x y}` inline", "x.md"), [], "code is the owner's text");
assert.deepEqual(leftovers("{ \"a\": 1 }", "x.json"), [], "only Markdown is read for braces");
assert.deepEqual(leftovers("nothing to do", "x.md"), []);
// the docs sites are retired (tracker: M3L-298): no option brings one back, and a project needs no `site`
assert.ok(!base.bootstrap.options.includes("docs"), "docs is not an option");
const noSite = go({ kind: "plugin", claude: true, projects: base.projects.map(({ site, ...entry }) => entry) });
assert.deepEqual(noSite.files, out.files, "a project without a site renders the same files");
assert.equal(noSite.project.site, undefined);
assert.ok(!out.files.some((f) => /docs\.config\.mjs|tools\/deploy|workflows\/docs|environments/.test(f.to)), "no docs-site file and no environment cleanup is written");
assert.ok(text(dated, "README.md").includes("](CONTRIBUTING.md)"), "the README links the repository's own CONTRIBUTING");
assert.ok(text(dated, ".github/dependency-review-config.yml").includes("allow-dependencies-licenses: []"), "the dependency-review config is the empty list");
assert.deepEqual(dated.orgSecrets, [], "a new repository is shared no organization secret");
// the sync entry matches the shape sync.json uses
assert.equal(out.syncEntry, '"m3l-plugins": { "flags": [] }');
console.log("BOOTSTRAP RENDER BEHAVES");
