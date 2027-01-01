// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// dependabot-merge.yml, the shared workflow that approves a Dependabot pull request and turns on auto-merge.
// Two kinds of check: the rules that keep it safe to run for every repository (who counts as Dependabot, no
// checkout, no pull_request_target, a read-only GITHUB_TOKEN, an App token scoped to one repository), and its
// decision step run for real under bash against a stub `gh`, so a major update, a sensitive tool, a foreign
// commit or a failed call never reaches an approval.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

const root = path.join(import.meta.dirname, "..");
const workflow = readFileSync(path.join(root, ".github", "workflows", "dependabot-merge.yml"), "utf8");
const code = workflow
  .split("\n")
  .filter((line) => !/^\s*#/.test(line))
  .join("\n");

/** The script of the decision step, with its YAML indentation removed. */
function decisionScript() {
  const lines = workflow.split("\n");
  const start = lines.findIndex((line) => line.includes("- name: Approve and turn on auto-merge"));
  assert.notEqual(start, -1, "the decision step exists");
  const run = lines.findIndex((line, i) => i > start && /^\s+run: \|$/.test(line));
  assert.notEqual(run, -1, "the step has a run block");
  const body = [];
  for (const line of lines.slice(run + 1)) {
    if (line.trim() !== "" && !line.startsWith("          ")) break;
    body.push(line.slice(10));
  }
  return body.join("\n");
}

/** A list the decision step receives as a block of lines: the tools or the folders that wait for a person. */
function listed(name) {
  const block = new RegExp(`^ {10}${name}: \\|\\n((?: {12}\\S.*\\n)+)`, "m").exec(workflow);
  assert.ok(block, `the decision step lists ${name}`);
  return block[1].split("\n").map((line) => line.trim()).filter(Boolean);
}
const sensitiveTools = () => listed("SENSITIVE_TOOLS");
const sensitiveFolders = () => listed("SENSITIVE_FOLDERS");

const dependabotCommit = {
  sha: "abc123",
  author: { login: "dependabot[bot]" },
  committer: { login: "web-flow" },
  commit: { verification: { verified: true, reason: "valid" } },
};
const older = (fields) => ({ ...dependabotCommit, sha: "old456", ...fields });

/**
 * Runs the decision step. The stub gh prints COMMITS for the commits call, APPROVED for the reviews call,
 * fails the commits call when FAIL_COMMITS is set, and records every call.
 */
function run({
  updateType,
  names = "actions/checkout",
  files = [{ filename: ".github/workflows/verify.yml" }],
  commits = [dependabotCommit],
  approved = 0,
  failCommits = false,
  failFiles = false,
  failLabel = false,
}) {
  const dir = mkdtempSync(path.join(tmpdir(), "dependabot-automerge-"));
  const log = path.join(dir, "gh.log");
  writeFileSync(log, "");
  writeFileSync(
    path.join(dir, "gh"),
    [
      "#!/usr/bin/env bash",
      `printf '%s\\n' "$*" >>"${log}"`,
      'case "$*" in',
      '  api*/commits*) [ -n "${FAIL_COMMITS:-}" ] && exit 1; printf "%s" "$COMMITS" ;;',
      '  api*/files*) [ -n "${FAIL_FILES:-}" ] && exit 1; printf "%s" "$FILES" ;;',
      '  api*/reviews*) printf "%s" "$APPROVED" ;;',
      '  "pr edit"*) [ -n "${FAIL_LABEL:-}" ] && exit 1 ;;',
      "esac",
      "",
    ].join("\n"),
  );
  chmodSync(path.join(dir, "gh"), 0o755);
  const result = spawnSync("bash", ["-c", decisionScript()], {
    encoding: "utf8",
    env: {
      PATH: `${dir}:${process.env.PATH}`,
      GH_TOKEN: "stub",
      GH_REPO: "monte3l/example",
      PR_NUMBER: "7",
      HEAD_SHA: "abc123",
      UPDATE_TYPE: updateType,
      DEPENDENCY_NAMES: names,
      SENSITIVE_TOOLS: `${sensitiveTools().join("\n")}\n`,
      SENSITIVE_FOLDERS: `${sensitiveFolders().join("\n")}\n`,
      FILES: typeof files === "string" ? files : JSON.stringify(files),
      ...(failFiles ? { FAIL_FILES: "1" } : {}),
      COMMITS: JSON.stringify(commits),
      APPROVED: String(approved),
      APP_SLUG: "monte3l-dependabot",
      ...(failCommits ? { FAIL_COMMITS: "1" } : {}),
      ...(failLabel ? { FAIL_LABEL: "1" } : {}),
    },
  });
  const calls = readFileSync(log, "utf8").split("\n").filter(Boolean);
  return { status: result.status, stdout: result.stdout, calls };
}

const approvedIt = (calls) =>
  calls.some((call) => call.startsWith("api -X POST repos/monte3l/example/pulls/7/reviews -f commit_id=abc123 -f event=APPROVE"));
const autoOn = (calls) => calls.includes("pr merge 7 --auto --squash --match-head-commit abc123");
const autoOff = (calls) => calls.includes("pr merge 7 --disable-auto");

describe("dependabot-merge.yml: who and what it trusts", () => {
  it("is a reusable workflow only, never pull_request_target", () => {
    assert.match(code, /^on:\n {2}workflow_call:/m);
    assert.doesNotMatch(code, /pull_request_target/);
  });

  it("decides who is Dependabot by the pull request's author, never github.actor", () => {
    assert.match(code, /github\.event\.pull_request\.user\.login == 'dependabot\[bot\]'/);
    assert.match(code, /github\.event\.sender\.login == 'dependabot\[bot\]'/);
    assert.doesNotMatch(code, /github\.actor/);
  });

  it("refuses a pull request from a fork or into another branch", () => {
    assert.match(code, /github\.event\.pull_request\.head\.repo\.full_name == github\.repository/);
    assert.match(code, /github\.event\.pull_request\.base\.ref == github\.event\.repository\.default_branch/);
  });

  it("runs once per pull request at a time", () => {
    assert.match(code, /concurrency:\n\s+group: dependabot-merge-\$\{\{ github\.event\.pull_request\.number \}\}\n\s+cancel-in-progress: true/);
  });

  it("never checks out the pull request", () => {
    assert.doesNotMatch(code, /actions\/checkout/);
  });

  it("keeps GITHUB_TOKEN read-only and the workflow default empty", () => {
    assert.match(code, /^permissions: \{\}$/m);
    const block = /^ {4}permissions:\n((?: {6}.+\n)+)/m.exec(workflow);
    assert.ok(block, "the job declares its permissions");
    const levels = block[1].split("\n").filter(Boolean).map((line) => line.replace(/#.*/, "").trim());
    assert.deepEqual(levels, ["contents: read", "pull-requests: read"]);
  });

  it("scopes the App token to this repository and to contents, pull requests and workflows", () => {
    assert.match(code, /repositories: \$\{\{ github\.event\.repository\.name \}\}/);
    const granted = [...code.matchAll(/^\s+permission-([a-z-]+): (\w+)$/gm)].map((m) => `${m[1]}=${m[2]}`);
    assert.deepEqual(granted.sort(), ["contents=write", "pull-requests=write", "workflows=write"]);
  });

  it("passes event data to the script through env, never inline", () => {
    assert.doesNotMatch(decisionScript(), /\$\{\{/);
  });

  it("pins every action to a full commit SHA", () => {
    for (const [, ref] of code.matchAll(/uses: [^@\s]+@(\S+)/g)) assert.match(ref, /^[0-9a-f]{40}$/);
  });
});

describe("dependabot-merge.yml: the decision step", () => {
  for (const updateType of ["version-update:semver-patch", "version-update:semver-minor"]) {
    it(`approves and turns on auto-merge for ${updateType}`, () => {
      const { status, calls } = run({ updateType });
      assert.equal(status, 0);
      assert.ok(approvedIt(calls), calls.join("\n"));
      assert.ok(autoOn(calls), calls.join("\n"));
    });
  }

  it("does not approve twice for the same head commit", () => {
    const { status, calls } = run({ updateType: "version-update:semver-patch", approved: 1 });
    assert.equal(status, 0);
    assert.ok(!approvedIt(calls));
    assert.ok(autoOn(calls));
  });

  for (const updateType of ["version-update:semver-major", ""]) {
    it(`holds a ${updateType || "missing"} update type with the label and auto-merge off`, () => {
      const { status, calls } = run({ updateType });
      assert.equal(status, 0);
      assert.ok(calls.includes("pr edit 7 --add-label major-update"), calls.join("\n"));
      assert.ok(autoOff(calls));
      assert.ok(calls.indexOf("pr merge 7 --disable-auto") < calls.indexOf("pr edit 7 --add-label major-update"));
      assert.ok(!approvedIt(calls));
      assert.ok(!autoOn(calls));
    });
  }

  it("holds a pull request with a commit someone else pushed", () => {
    const pushed = older({ author: { login: "someone" } });
    const { status, calls } = run({ updateType: "version-update:semver-patch", commits: [pushed, dependabotCommit] });
    assert.equal(status, 0);
    assert.ok(!approvedIt(calls));
    assert.ok(autoOff(calls));
  });

  it("holds a pull request with an unverified Dependabot commit", () => {
    const unsigned = { ...dependabotCommit, commit: { verification: { verified: false, reason: "unsigned" } } };
    const { calls } = run({ updateType: "version-update:semver-minor", commits: [unsigned] });
    assert.ok(!approvedIt(calls));
    assert.ok(autoOff(calls));
  });

  it("holds a pull request whose commit list is empty or may be cut off at one page", () => {
    assert.ok(!approvedIt(run({ updateType: "version-update:semver-patch", commits: [] }).calls));
    const many = Array.from({ length: 100 }, () => dependabotCommit);
    assert.ok(!approvedIt(run({ updateType: "version-update:semver-patch", commits: many }).calls));
  });

  it("holds a commit that names Dependabot as author but was committed and signed by someone else", () => {
    const forged = older({ committer: { login: "someone" } });
    const { calls } = run({ updateType: "version-update:semver-patch", commits: [forged, dependabotCommit] });
    assert.ok(!approvedIt(calls));
    assert.ok(autoOff(calls));
  });

  it("holds when the head commit it was started for is no longer on the pull request", () => {
    const { calls } = run({ updateType: "version-update:semver-patch", commits: [older({})] });
    assert.ok(!approvedIt(calls));
    assert.ok(autoOff(calls));
  });

  it("turns auto-merge off before labelling, and a missing label does not fail the run", () => {
    const { status, calls } = run({ updateType: "version-update:semver-major", failLabel: true });
    assert.equal(status, 0);
    assert.ok(calls.indexOf("pr merge 7 --disable-auto") < calls.indexOf("pr edit 7 --add-label major-update"));
    assert.ok(!approvedIt(calls));
  });

  it("fails without approving when the commit list cannot be read", () => {
    const { status, calls } = run({ updateType: "version-update:semver-patch", failCommits: true });
    assert.notEqual(status, 0);
    assert.ok(!approvedIt(calls));
    assert.ok(!autoOn(calls));
  });
});

describe("dependabot-merge.yml: sensitive tools wait for a person", () => {
  const patch = "version-update:semver-patch";
  const minor = "version-update:semver-minor";
  const expected = ["anthropics/claude-code-action", "@anthropic-ai/claude-code", "@vscode/vsce", "ovsx"];

  /** Held: auto-merge off, no approval, no auto-merge, and no label, because `major-update` would be wrong. */
  function assertHeld({ status, stdout, calls }, reason) {
    assert.equal(status, 0);
    assert.ok(autoOff(calls), calls.join("\n"));
    assert.ok(!approvedIt(calls), calls.join("\n"));
    assert.ok(!autoOn(calls), calls.join("\n"));
    assert.ok(!calls.some((call) => call.startsWith("pr edit")), calls.join("\n"));
    assert.match(stdout, /^::notice title=Held for review::/m);
    assert.ok(stdout.includes(reason), stdout);
  }

  it("lists the four tools, and the blueprint README names the same ones", () => {
    assert.deepEqual(sensitiveTools(), expected);
    const readme = readFileSync(path.join(root, "blueprint", "README.md"), "utf8");
    const row = readme.split("\n").find((line) => line.startsWith("| Sensitive tools |"));
    assert.ok(row, "the README has a Sensitive tools row");
    for (const tool of expected) assert.ok(row.includes(`\`${tool}\``), tool);
  });

  it("reads the names of every dependency in the pull request from fetch-metadata", () => {
    assert.match(code, /DEPENDENCY_NAMES: \$\{\{ steps\.meta\.outputs\.dependency-names \}\}/);
  });

  for (const tool of expected) {
    for (const updateType of [patch, minor]) {
      it(`holds ${tool} alone for ${updateType}`, () => assertHeld(run({ updateType, names: tool }), tool));
    }

    it(`holds a whole group that includes ${tool}, wherever it is in the list`, () => {
      assertHeld(run({ updateType: patch, names: `${tool}, eslint, typescript` }), tool);
      assertHeld(run({ updateType: patch, names: `eslint, ${tool}, typescript` }), tool);
      assertHeld(run({ updateType: minor, names: `eslint, typescript, ${tool}` }), tool);
    });
  }

  it("holds an action written in another case or used from a subfolder", () => {
    for (const names of ["Anthropics/Claude-Code-Action", "anthropics/claude-code-action/base-action"]) {
      assertHeld(run({ updateType: patch, names }), "anthropics/claude-code-action");
    }
  });

  for (const names of ["", "  ", "eslint, , typescript", "eslint,", "two words"]) {
    it(`holds when the names cannot be read: ${JSON.stringify(names)}`, () => {
      assertHeld(run({ updateType: patch, names }), "could not be read");
    });
  }

  const expectedFolders = ["tools/release", "tools/publish-vscode", "tools/sign-in"];
  const inFolder = (folder) => [{ filename: `${folder}/package.json` }, { filename: `${folder}/package-lock.json` }];
  const elsewhere = { filename: "tools/lint/package-lock.json" };

  it("lists the three folders, and the blueprint README names the same ones", () => {
    assert.deepEqual(sensitiveFolders(), expectedFolders);
    const readme = readFileSync(path.join(root, "blueprint", "README.md"), "utf8");
    const row = readme.split("\n").find((line) => line.startsWith("| Sensitive folders |"));
    assert.ok(row, "the README has a Sensitive folders row");
    for (const folder of expectedFolders) assert.ok(row.includes(`\`${folder}\``), folder);
  });

  it("lists the tools in lower case, because the names are lower-cased before they are compared", () => {
    for (const tool of sensitiveTools()) assert.equal(tool, tool.toLowerCase());
  });

  it("SECURITY.md names the same tools and folders", () => {
    const security = readFileSync(path.join(root, "SECURITY.md"), "utf8");
    const start = security.indexOf("An update to a tool that publishes extensions");
    assert.notEqual(start, -1, "SECURITY.md describes the updates that wait for a person");
    const paragraph = security.slice(start, security.indexOf("\n\n", start));
    const named = [...paragraph.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    assert.deepEqual(named, [...sensitiveTools(), ...sensitiveFolders()]);
  });

  for (const folder of expectedFolders) {
    for (const updateType of [patch, minor]) {
      it(`holds any package in ${folder} for ${updateType}`, () => {
        assertHeld(run({ updateType, names: "any-package", files: inFolder(folder) }), folder);
      });
    }

    it(`holds an update that touches ${folder} together with other folders, wherever it is in the list`, () => {
      assertHeld(run({ updateType: patch, names: "a, b", files: [...inFolder(folder), elsewhere] }), folder);
      assertHeld(run({ updateType: patch, names: "a, b", files: [elsewhere, ...inFolder(folder)] }), folder);
    });
  }

  it("holds a copy of a sensitive folder inside a template, and a file moved out of one", () => {
    assertHeld(run({ updateType: patch, names: "a", files: inFolder("templates/packs/publishing/files/tools/release") }), "tools/release");
    const moved = [{ filename: "tools/other/package.json", previous_filename: "tools/sign-in/package.json" }];
    assertHeld(run({ updateType: patch, names: "a", files: moved }), "tools/sign-in");
  });

  it("holds when the changed files cannot be read in full", () => {
    const many = Array.from({ length: 100 }, () => elsewhere);
    for (const files of [[], {}, "", "not json", [{}], [{ filename: "" }], many]) {
      assertHeld(run({ updateType: patch, files }), "could not be read in full");
    }
    assertHeld(run({ updateType: patch, failFiles: true }), "could not be read in full");
  });

  it("still approves a folder whose name only looks like a sensitive one", () => {
    for (const filename of ["tools/release-notes/package.json", "mytools/release/package.json", "tools/release", "docs/tools-sign-in.md"]) {
      const { status, calls } = run({ updateType: patch, names: "a", files: [{ filename }, elsewhere] });
      assert.equal(status, 0);
      assert.ok(approvedIt(calls), filename);
      assert.ok(autoOn(calls), filename);
    }
  });

  it("still labels a major update to a sensitive tool as major", () => {
    const { calls } = run({ updateType: "version-update:semver-major", names: "ovsx" });
    assert.ok(calls.includes("pr edit 7 --add-label major-update"));
    assert.ok(autoOff(calls));
    assert.ok(!approvedIt(calls));
  });

  for (const names of ["eslint", "eslint, typescript", "@vscode/vsce-sign", "ovsx-helper", "@types/ovsx"]) {
    it(`still approves ${names}`, () => {
      for (const updateType of [patch, minor]) {
        const { status, calls } = run({ updateType, names });
        assert.equal(status, 0);
        assert.ok(approvedIt(calls), calls.join("\n"));
        assert.ok(autoOn(calls), calls.join("\n"));
      }
    });
  }
});
