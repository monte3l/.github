// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// A ratchet for the throwaway repositories the tests build. A fixture `git commit` signs when the machine has
// `commit.gpgsign` on, and inside the Claude Code sandbox gpg cannot reach ~/.gnupg, so the test fails there
// with "gpg failed to sign the data" although nothing it checks is wrong. A test that makes a commit sets
// `-c commit.gpgsign=false` on that commit, or once for the whole fixture (in a git helper, or with
// `git config commit.gpgsign false`), which keeps the fixture the same on every machine.
// blueprint/README.md, "Sandbox prerequisites", states the rule.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const root = path.join(import.meta.dirname, "..");

/**
 * Test files that mention a commit only as text and never run one: a hook reads the command, or the file
 * holds examples of the matcher below.
 */
const TEXT_ONLY = new Set(["harness-guard-shell-portability.test.mjs", "fixture-git-signing.test.mjs"]);

/** Signing switched off for commits: `commit.gpgsign=false` in a `-c`, or `"commit.gpgsign", "false"` in a `git config`. `tag.gpgsign` does not count. */
const SIGNING_OFF = /commit\.gpgsign(=|",\s*")false/;

/** A quoted "commit" that is an argument of a command, not a JSON key. */
const COMMIT_ARGUMENT = /"commit"\s*[,\])]/;

/**
 * The lines that run `git commit` (a quoted "commit" argument, not `hash-object -t commit`) with signing still on.
 * A line that switches signing off for the whole fixture, and is not a commit itself, covers every commit in the
 * file. A line that sets it to true, as a test of the push guard does, covers none. Comment lines count for nothing.
 */
export function unsignedCommitLines(text) {
  const lines = text
    .split("\n")
    .filter((line) => !/^\s*(\/\/|\/?\*)/.test(line))
    .map((line) => line.replace(/"-t",\s*"commit"/g, ""));
  const isCommit = (line) => COMMIT_ARGUMENT.test(line);
  if (lines.some((line) => !isCommit(line) && SIGNING_OFF.test(line))) return [];
  return lines.filter((line) => isCommit(line) && !SIGNING_OFF.test(line));
}

test("a test that makes a git commit switches signing off for it", () => {
  const offenders = [];
  for (const name of readdirSync(path.join(root, "tests"))) {
    if (!name.endsWith(".test.mjs") || TEXT_ONLY.has(name)) continue;
    for (const line of unsignedCommitLines(readFileSync(path.join(root, "tests", name), "utf8"))) offenders.push(`${name}: ${line.trim()}`);
  }
  assert.deepEqual(offenders, [], 'add "-c", "commit.gpgsign=false" before "commit" in the fixture (blueprint/README.md, Sandbox prerequisites)');
});

test("the allowance names only files that exist and that really mention a commit", () => {
  for (const name of TEXT_ONLY) {
    const text = readFileSync(path.join(root, "tests", name), "utf8");
    assert.ok(COMMIT_ARGUMENT.test(text), `${name} no longer mentions a commit: remove it from TEXT_ONLY`);
  }
});

test("the matcher flags a signing commit and accepts the ways to switch signing off", () => {
  assert.equal(unsignedCommitLines('git(dir, "commit", "-q", "-m", "x");').length, 1);
  assert.equal(unsignedCommitLines('git(dir, "-c", "commit.gpgsign=false", "commit", "-q");').length, 0);
  // Once for the whole fixture: a git helper that always passes the flag, or a repository setting.
  assert.equal(unsignedCommitLines('const run = (a) => git(["-c", "commit.gpgsign=false", ...a]);\nrun(["commit", "-q"]);').length, 0);
  assert.equal(unsignedCommitLines('git(dir, "config", "commit.gpgsign", "false");\ngit(dir, "commit", "-q");').length, 0);
  // A test that turns signing ON does not cover a commit that never turned it off.
  assert.equal(unsignedCommitLines('git(repo, "config", "commit.gpgsign", "true");\ngit(main, "commit", "-q");').length, 1);
  // A commit that switches it off itself does not cover the next one.
  assert.equal(unsignedCommitLines('git(a, "-c", "commit.gpgsign=false", "commit", "-q");\ngit(b, "commit", "-q");').length, 1);
  assert.equal(unsignedCommitLines('spawnSync("git", ["hash-object", "-t", "commit", "-w"]);').length, 0);
  // Not a commit: a JSON key, and a comment that mentions the setting.
  assert.equal(unsignedCommitLines('echo \'{"data":{"commit":{"oid":"abc"}}}\'').length, 0);
  // A comment, or a setting for tags, does not switch commit signing off for the file.
  assert.equal(unsignedCommitLines('/** uses commit.gpgsign=false */\ngit(dir, "commit", "-q");').length, 1);
  assert.equal(unsignedCommitLines('git(dir, "-c", "tag.gpgsign=false", "tag", "v1");\ngit(dir, "commit", "-q");').length, 1);
});
