// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// The report step of docs-freshness.yml, run for real under bash against a stub `gh` and a stub `node`: when
// it opens, edits and closes the "Docs pages need review" issue, and that `max_age` reaches the kit as data.
// The template and this repository's copy must differ only in the checkout ref.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

const root = path.join(import.meta.dirname, "..");
const template = readFileSync(path.join(root, "workflow-templates", "docs-freshness.yml"), "utf8");
const copy = readFileSync(path.join(root, ".github", "workflows", "docs-freshness.yml"), "utf8");

/** The script of the step named "Report the pages ...", with its YAML indentation removed. */
function reportScript(text) {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line.includes("- name: Report the pages nobody has touched"));
  assert.notEqual(start, -1, "the report step exists");
  const run = lines.findIndex((line, i) => i > start && /^\s+run: \|$/.test(line));
  assert.notEqual(run, -1, "the step has a run block");
  const body = [];
  for (const line of lines.slice(run + 1)) {
    if (line.trim() !== "" && !line.startsWith("          ")) break;
    body.push(line.slice(10));
  }
  return body.join("\n");
}

const REPORT = "1 of 9 pages need a look\n";

/**
 * Runs the script. `existing` is the number `gh issue list` prints (empty: no open issue), `viewBody` what
 * `gh issue view` prints, `report` what the kit prints and `code` its exit code.
 */
function run({ code = 0, existing = "", viewBody = "", report = REPORT, maxAge } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "docs-freshness-"));
  const gh = path.join(dir, "gh.log");
  const node = path.join(dir, "node.log");
  writeFileSync(gh, "");
  writeFileSync(node, "");
  writeFileSync(
    path.join(dir, "gh"),
    `#!/usr/bin/env bash
printf '%s\\n' "$*" >>"${gh}"
case "$1 $2" in
  "issue list") printf '%s' "$STUB_EXISTING" ;;
  "issue view") printf '%s' "$STUB_VIEW_BODY" ;;
esac
exit 0
`,
  );
  writeFileSync(
    path.join(dir, "node"),
    `#!/usr/bin/env bash
printf '%s\\n' "$@" >>"${node}"
printf '%s' "$STUB_REPORT"
exit "$STUB_CODE"
`,
  );
  chmodSync(path.join(dir, "gh"), 0o755);
  chmodSync(path.join(dir, "node"), 0o755);
  const script = path.join(dir, "step.sh");
  writeFileSync(script, reportScript(copy));
  const result = spawnSync("bash", ["-e", script], {
    cwd: dir,
    encoding: "utf8",
    env: {
      PATH: `${dir}:${process.env.PATH}`,
      RUNNER_TEMP: dir,
      GITHUB_STEP_SUMMARY: path.join(dir, "summary.md"),
      GH_TOKEN: "stub",
      MAX_AGE: maxAge ?? "",
      STUB_EXISTING: existing,
      STUB_VIEW_BODY: viewBody,
      STUB_REPORT: report,
      STUB_CODE: String(code),
    },
  });
  const calls = readFileSync(gh, "utf8").split("\n").filter(Boolean);
  const nodeCalls = readFileSync(node, "utf8").split("\n").filter(Boolean);
  const writes = calls.filter((c) => /^(issue (create|edit|close)|label create)/.test(c));
  return { result, calls, nodeCalls, writes };
}

describe("docs-freshness.yml", () => {
  it("is the same in the template and in this repository, but for the checkout ref", () => {
    const normalise = (text) => text.replace(/^(\s+ref: ).*$/m, "$1REF");
    assert.equal(normalise(copy), normalise(template));
    assert.match(template, /ref: \$default-branch/);
    assert.match(copy, /ref: main/);
  });

  it("takes max_age as an optional string input and reads it only through the environment", () => {
    for (const text of [template, copy]) {
      assert.match(text, /workflow_dispatch:\n\s+inputs:\n\s+max_age:\n[\s\S]*?type: string\n\s+required: false/);
      assert.equal(text.match(/\$\{\{\s*inputs\.max_age\s*\}\}/g)?.length, 1, "named once");
      assert.match(text, /MAX_AGE: \$\{\{ inputs\.max_age \}\}/);
      assert.doesNotMatch(reportScript(text), /\$\{\{/, "no expression inside the script");
    }
  });

  it("does nothing when every page is fresh and no issue is open", () => {
    const { result, writes } = run({ code: 0 });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(writes, []);
  });

  it("closes the open issue when every page is fresh again", () => {
    const { result, writes } = run({ code: 0, existing: "42" });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(writes.length, 1);
    assert.match(writes[0], /^issue close 42 --comment /);
  });

  it("creates the labels and opens the issue on a finding with no open issue", () => {
    const { result, writes } = run({ code: 1 });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(writes.length, 3);
    assert.match(writes[0], /^label create freshness /);
    assert.match(writes[1], /^label create area:docs /);
    assert.match(writes[2], /^issue create --title Docs pages need review --label area:docs --label freshness --body-file /);
  });

  it("leaves an open issue alone when the report is the same", () => {
    const { result, writes } = run({ code: 1, existing: "42", viewBody: REPORT });
    assert.equal(result.status, 0, result.stderr);
    assert.ok(!writes.some((c) => c.startsWith("issue edit") || c.startsWith("issue create")), writes.join("\n"));
  });

  it("edits an open issue when the report changed", () => {
    const { result, writes } = run({ code: 1, existing: "42", viewBody: "an older report\n" });
    assert.equal(result.status, 0, result.stderr);
    const edit = writes.find((c) => c.startsWith("issue edit"));
    assert.match(edit, /^issue edit 42 --body-file .* --add-label freshness --add-label area:docs$/);
    assert.ok(!writes.some((c) => c.startsWith("issue create")));
  });

  for (const code of [2, 3]) {
    it(`fails the run and touches no issue when the kit exits ${code}`, () => {
      const { result, calls } = run({ code, existing: "42" });
      assert.equal(result.status, code);
      assert.deepEqual(calls, [], "no gh call at all");
    });
  }

  it("passes no flag when max_age is empty", () => {
    const { nodeCalls } = run({ code: 0 });
    assert.deepEqual(nodeCalls, ["design/source/docs-kit/freshness.mjs"]);
  });

  it("passes max_age to the kit as one argument, even when it is not a number", () => {
    // The stub prints one argument per line, so a split value would show as extra lines.
    assert.deepEqual(run({ code: 0, maxAge: "1" }).nodeCalls, ["design/source/docs-kit/freshness.mjs", "--max-age", "1"]);
    // The kit is what refuses it (exit 2); the shell must hand it over without running it.
    const hostile = run({ code: 2, maxAge: "1; touch pwned", existing: "42" });
    assert.deepEqual(hostile.nodeCalls, ["design/source/docs-kit/freshness.mjs", "--max-age", "1; touch pwned"]);
    assert.equal(hostile.result.status, 2);
    assert.deepEqual(hostile.calls, []);
  });
});
