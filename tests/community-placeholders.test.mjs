// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// The root community files are published on monte3l.com and inherited by every repository that has no
// copy of its own, so a placeholder such as `[conduct address: to be set]` must never reach `main`.
// A change that still holds one fails here until the real value is written.
// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const root = path.join(import.meta.dirname, "..");
const FILES = ["CODE_OF_CONDUCT.md", "CONTRIBUTING.md", "GOVERNANCE.md", "PRIVACY.md", "SECURITY.md", "SUPPORT.md"];

/** A bracketed placeholder that says it is still to be set, on one line. */
const PLACEHOLDER = /\[[^\]\n]*\bto be set\b[^\]\n]*\]/i;

test("no root community file holds a placeholder that is still to be set", () => {
  for (const file of FILES) {
    const found = PLACEHOLDER.exec(readFileSync(path.join(root, file), "utf8"));
    assert.equal(found, null, `${file} still holds ${found?.[0]}`);
  }
});

test("the pattern catches the markers used in the Code of Conduct and nothing ordinary", () => {
  assert.ok(PLACEHOLDER.test("**[conduct address: to be set]**"));
  assert.ok(PLACEHOLDER.test("[Reviewer address: To Be Set]"));
  assert.ok(!PLACEHOLDER.test("The address is to be set by an owner, and [a link](x) follows."));
  assert.ok(!PLACEHOLDER.test("[conduct address]"));
});
