// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// A ratchet for a bare `mktemp` in the shell scripts. On macOS, `mktemp` with no template ignores $TMPDIR and
// writes under /var/folders/.../T, which the Claude Code sandbox does not allow, so the script fails with
// "Operation not permitted" inside it. Claude Code sets $TMPDIR to a directory the sandbox can write, and
// `mktemp "${TMPDIR:-/tmp}/name.XXXXXX"` honors it on macOS, Linux and in CI. blueprint/README.md, "Shell
// scripts", states the rule.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const root = path.join(import.meta.dirname, "..");

function scripts() {
  const found = [];
  for (const dir of ["bin", "bin/lib", "tests"]) {
    for (const name of readdirSync(path.join(root, dir))) {
      if (name.endsWith(".sh")) found.push(`${dir}/${name}`);
    }
  }
  return found;
}

/** Lines that run `mktemp` without a template, which is any `mktemp` line with no `XXXXXX`. Comments are skipped. */
export function bareMktemp(text) {
  return text.split("\n").filter((line) => /\bmktemp\b/.test(line) && !/^\s*#/.test(line) && !line.includes("XXXXXX"));
}

test("no script calls mktemp without a template under $TMPDIR", () => {
  const found = [];
  for (const file of scripts()) {
    for (const line of bareMktemp(readFileSync(path.join(root, file), "utf8"))) found.push(`${file}: ${line.trim()}`);
  }
  assert.deepEqual(found, [], 'use mktemp "${TMPDIR:-/tmp}/NAME.XXXXXX" (blueprint/README.md, Shell scripts)');
});

test("the matcher sees a bare call and accepts a templated one", () => {
  assert.equal(bareMktemp('work="$(mktemp -d)"').length, 1);
  assert.equal(bareMktemp('f="$(mktemp)"').length, 1);
  assert.equal(bareMktemp('work="$(mktemp -d "${TMPDIR:-/tmp}/x.XXXXXX")"').length, 0);
  assert.equal(bareMktemp('# mktemp -d is bare here').length, 0);
});
