// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// blueprint/docs-keep.json, bin/lib/docs-keep.mjs and the `docs: keep list` item of apply-repo-baseline.sh.
// The item is run the way baseline-dependabot-lockfiles runs its own: the real function is taken out of the
// script, and a stub gh serves the file list and applies the script's own `--jq` expression.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { classify, globToRegExp, validateList } from "../bin/lib/docs-keep.mjs";

const root = path.join(import.meta.dirname, "..");
const realList = JSON.parse(readFileSync(path.join(root, "blueprint", "docs-keep.json"), "utf8"));
const cli = path.join(root, "bin", "lib", "docs-keep.mjs");

const LIST = {
  docs: ["**/*.md"],
  reasons: { Required: "a badge reads it", Agent: "agents read it" },
  notDocs: [
    { paths: [".claude/**"], why: "agent files" },
    { paths: ["skills/**"], repos: ["m3l-a"], why: "plugin content" },
  ],
  keep: [
    { paths: ["README.md", "SECURITY.md"], reason: "Required", why: "badges" },
    { paths: ["docs/research/*-refresh.md"], reason: "Agent", why: "state" },
    { paths: ["notes/**"], repos: ["m3l-a"], reason: "Agent", why: "only here" },
  ],
  leaving: { why: "moves", files: { "m3l-a": ["docs/decisions/0001-x.md"] } },
};

test("globs: * stays in one folder, ** crosses folders and may match none", () => {
  assert.ok(globToRegExp("docs/*.md").test("docs/a.md"));
  assert.ok(!globToRegExp("docs/*.md").test("docs/x/a.md"));
  assert.ok(globToRegExp("**/*.md").test("a.md"));
  assert.ok(globToRegExp("**/*.md").test("a/b/c.md"));
  assert.ok(globToRegExp("knowledge/**").test("knowledge/raw/a.md"));
  assert.ok(!globToRegExp("README.md").test("READMEXmd"), "a dot is literal");
  assert.ok(!globToRegExp("README.md").test("docs/README.md"), "a pattern is anchored at the root");
});

test("a file is checked against notDocs, then leaving, then keep, and the rest is unlisted", () => {
  const paths = [
    "README.md",
    "SECURITY.md",
    ".claude/CLAUDE.md",
    "skills/x/SKILL.md",
    "docs/research/harness-refresh.md",
    "docs/decisions/0001-x.md",
    "docs/decisions/0002-new.md",
    "notes/a.md",
    "src/index.ts",
    "",
  ];
  assert.deepEqual(classify(paths, LIST, "m3l-a"), { docs: 6, kept: 4, leaving: 1, unlisted: ["docs/decisions/0002-new.md"] });
});

test("a pattern scoped with repos applies to those repositories only, and leaving is per repository", () => {
  const r = classify(["skills/x/SKILL.md", "notes/a.md", "docs/decisions/0001-x.md"], LIST, "m3l-b");
  assert.deepEqual(r.unlisted, ["docs/decisions/0001-x.md", "notes/a.md", "skills/x/SKILL.md"]);
});

test("the list is validated: a pattern in leaving, an unknown reason, a missing why", () => {
  assert.deepEqual(validateList(LIST), []);
  const bad = structuredClone(LIST);
  bad.leaving.files["m3l-a"].push("docs/decisions/*.md");
  bad.keep[0].reason = "Nice to have";
  delete bad.notDocs[0].why;
  bad.keep[1].repos = [];
  const problems = validateList(bad).join("\n");
  assert.match(problems, /leaving\.files\.m3l-a: "docs\/decisions\/\*\.md" is not an exact path/);
  assert.match(problems, /keep\[0\]: reason "Nice to have" is not in reasons/);
  assert.match(problems, /notDocs\[0\]: needs a why/);
  assert.match(problems, /keep\[1\]: repos, when given, must be a non-empty list/);
});

test("blueprint/docs-keep.json is valid, and every repository it scopes is in projects.json", () => {
  assert.deepEqual(validateList(realList), []);
  const projects = JSON.parse(readFileSync(path.join(root, "blueprint", "projects.json"), "utf8"));
  const known = new Set([".github", ...(Array.isArray(projects) ? projects.map((p) => p.repo ?? p.name) : Object.keys(projects))]);
  const named = [
    ...[...realList.notDocs, ...realList.keep].flatMap((e) => e.repos ?? []),
    ...Object.keys(realList.leaving.files),
  ];
  for (const repo of named) assert.ok(known.has(repo), `${repo} is not in projects.json`);
});

test("this repository's own Markdown is all on the list", () => {
  const files = spawnSync("git", ["ls-files"], { cwd: root, encoding: "utf8" }).stdout.split("\n");
  assert.deepEqual(classify(files, realList, ".github").unlisted, []);
});

test("an eval's custom output style is a fixture, not documentation, and only in the repository that runs it", () => {
  const style = ["evals/styles/terse.md"];
  assert.deepEqual(classify(style, realList, "m3l-output-governor"), { docs: 0, kept: 0, leaving: 0, unlisted: [] });
  assert.deepEqual(classify(style, realList, "m3l-mentor").unlisted, style);
});

test("the CLI prints the counts as JSON, and refuses a list that is not valid", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "docs-keep-"));
  const good = path.join(dir, "good.json");
  writeFileSync(good, JSON.stringify(LIST));
  const ok = spawnSync("node", [cli, "m3l-a", good], { input: "README.md\nnew.md\n", encoding: "utf8" });
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(JSON.parse(ok.stdout), { docs: 2, kept: 1, leaving: 0, unlisted: ["new.md"] });
  const badPath = path.join(dir, "bad.json");
  writeFileSync(badPath, JSON.stringify({ ...LIST, keep: [{ paths: ["a.md"], reason: "Nope", why: "x" }] }));
  const bad = spawnSync("node", [cli, "m3l-a", badPath], { input: "", encoding: "utf8" });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /is not valid/);
  assert.equal(spawnSync("node", [cli], { input: "", encoding: "utf8" }).status, 2);
});

// --- the item in apply-repo-baseline.sh ---------------------------------------
const lines = readFileSync(path.join(root, "bin", "apply-repo-baseline.sh"), "utf8").split("\n");

/** The text of `name() { ... }` as it is in the script. */
function definition(name) {
  const start = lines.findIndex((line) => line.startsWith(`${name}() {`));
  assert.ok(start >= 0, `${name}() is not in the script`);
  const end = lines.findIndex((line, i) => i > start && line === "}");
  return lines.slice(start, end + 1).join("\n");
}

/**
 * @param {string[]} paths files in the repository
 * @param {{ truncated?: boolean, fail?: boolean, list?: object, mode?: string }} [options]
 */
function run(paths, { truncated = false, fail = false, list = LIST, mode = "check" } = {}) {
  // The function reads $here/docs-keep.json and $here/../bin/lib/docs-keep.mjs, as in blueprint/.
  const dir = mkdtempSync(path.join(tmpdir(), "docs-keep-item-"));
  const here = path.join(dir, "blueprint");
  mkdirSync(path.join(dir, "bin", "lib"), { recursive: true });
  mkdirSync(here);
  writeFileSync(path.join(dir, "bin", "lib", "docs-keep.mjs"), readFileSync(cli));
  writeFileSync(path.join(here, "docs-keep.json"), JSON.stringify(list));
  const tree = { truncated, tree: paths.map((p) => ({ path: p, type: "blob" })).concat([{ path: "docs", type: "tree" }]) };
  writeFileSync(path.join(dir, "tree.json"), JSON.stringify(tree));
  const program = `set -eEuo pipefail
trap 'exit 3' ERR
repo=monte3l/m3l-a mode=${mode} ok=0 drift=0 skipped=0
here=${JSON.stringify(here)}
gh() {
  ${fail ? "return 1" : ""}
  local expr="" prev=""
  for a in "$@"; do [[ "$prev" == --jq ]] && expr="$a"; prev="$a"; done
  jq -r "$expr" ${JSON.stringify(path.join(dir, "tree.json"))}
}
${definition("skip")}
${definition("check_docs_keep")}
check_docs_keep
echo "counts ok=$ok drift=$drift skipped=$skipped"
`;
  const r = spawnSync("bash", ["-c", program], { encoding: "utf8" });
  return { status: r.status, out: r.stdout, err: r.stderr };
}

test("item: every doc on the list is OK, with the kept and leaving counts", () => {
  const { status, out, err } = run(["README.md", "docs/decisions/0001-x.md", ".claude/a.md"]);
  assert.equal(status, 0, err);
  assert.match(out, /OK     docs: keep list: 1 kept, 1 leaving\n/);
  assert.match(out, /counts ok=1 drift=0/);
});

test("item: a doc not on the list is drift, named, and the hint comes only outside --check", () => {
  const { out } = run(["README.md", "docs/decisions/0002-new.md"]);
  assert.match(out, /DRIFT  docs: keep list: 1 doc file\(s\) not on the list: docs\/decisions\/0002-new\.md\n/);
  assert.doesNotMatch(out, /needs a decision/);
  assert.match(out, /counts ok=0 drift=1/);
  assert.match(run(["new.md"], { mode: "dry-run" }).out, /needs a decision for monte3l\/m3l-a/);
});

test("item: more than five unlisted docs are cut to five and a count", () => {
  const { out } = run(["a.md", "b.md", "c.md", "d.md", "e.md", "f.md", "g.md"]);
  assert.match(out, /7 doc file\(s\) not on the list: a\.md, b\.md, c\.md, d\.md, e\.md and 2 more\n/);
});

test("item: a truncated file list is skipped, never read as clean", () => {
  const { status, out } = run(["new.md"], { truncated: true });
  assert.equal(status, 0);
  assert.match(out, /SKIP   docs: keep list/);
  assert.match(out, /skipped=1/);
});

test("item: a failed call or a broken list exits 3, so the audit reads it as could not be checked", () => {
  const failed = run(["README.md"], { fail: true });
  assert.equal(failed.status, 3);
  assert.doesNotMatch(failed.out, /SKIP|OK|DRIFT/);
  const broken = run(["README.md"], { list: { docs: [] } });
  assert.equal(broken.status, 3);
  assert.doesNotMatch(broken.out, /OK|DRIFT/);
});
