// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// The required checks in blueprint/rulesets/main-branch.json against the places blueprint/README.md lists
// them. The file table once named five of the six (`Commit lint` was missing), and nothing noticed:
// the docs-kit parity checks do not read this row.
// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const root = path.join(import.meta.dirname, "..");
const readme = readFileSync(path.join(root, "blueprint", "README.md"), "utf8");
const ruleset = JSON.parse(readFileSync(path.join(root, "blueprint", "rulesets", "main-branch.json"), "utf8"));

const required = ruleset.rules
  .find((rule) => rule.type === "required_status_checks")
  .parameters.required_status_checks.map((check) => check.context);

/** The names in `names` that `text` does not mention in backticks. */
const unmentioned = (text, names) => names.filter((name) => !text.includes(`\`${name}\``));

test("the ruleset requires checks, so the comparisons below are not empty", () => {
  assert.ok(required.length >= 5, `only ${required.length} required checks found`);
});

test("the file table row for the main ruleset names every required check", () => {
  const row = readme.split("\n").find((line) => line.startsWith("| `rulesets/main-branch.json`"));
  assert.ok(row, "blueprint/README.md has no file table row for rulesets/main-branch.json");
  assert.deepEqual(unmentioned(row, required), [], "the file table row is missing required checks");
});

test("the warning about applying the ruleset names every required check", () => {
  const start = readme.indexOf("The blueprint requires the");
  assert.ok(start >= 0, "blueprint/README.md lost the sentence that starts 'The blueprint requires the'");
  const end = readme.indexOf("SHA-pinned", start);
  assert.ok(end > start, "the sentence no longer ends at 'SHA-pinned'");
  // The sentence is a wrapped blockquote: join its lines so a name split across two of them still counts.
  const sentence = readme.slice(start, end).replace(/\n>\s?/g, " ");
  assert.deepEqual(unmentioned(sentence, required), [], "the warning is missing required checks");
});

// CodeQL is gated by the code_scanning rule (merge protection), not a required check: the docs name its tools too.
const scanningTools = (ruleset.rules.find((rule) => rule.type === "code_scanning")?.parameters.code_scanning_tools ?? []).map(
  (tool) => tool.tool,
);

test("the file table row and the warning name every code scanning tool", () => {
  assert.ok(scanningTools.length > 0, "the ruleset has no code_scanning rule");
  const row = readme.split("\n").find((line) => line.startsWith("| `rulesets/main-branch.json`"));
  assert.deepEqual(unmentioned(row, scanningTools), [], "the file table row is missing code scanning tools");
  const start = readme.indexOf("The blueprint requires the");
  const sentence = readme.slice(start, readme.indexOf("SHA-pinned", start)).replace(/\n>\s?/g, " ");
  assert.deepEqual(unmentioned(sentence, scanningTools), [], "the warning is missing code scanning tools");
});

test("the comparison reports a check that a text leaves out", () => {
  assert.deepEqual(unmentioned("`verify` and `CodeQL`", ["verify", "CodeQL", "Commit lint"]), ["Commit lint"]);
  assert.deepEqual(unmentioned("verify and CodeQL", ["verify"]), ["verify"], "names must be in backticks");
});
