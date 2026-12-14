// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// The three sandbox-safe test rules from blueprint/README.md, "Sandbox prerequisites" (tracker: M3L-168), live
// in one verbatim starter, blueprint/files/sandbox-tests.md, written to .claude/rules/sandbox-tests.md and kept
// current by the template sync (tracker: M3L-314). The CLAUDE.md starter only points at it, so the rules have
// one source and a repository's own CLAUDE.md can diverge without freezing them.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { leftovers } from "../bin/lib/bootstrap.mjs";

const root = path.join(import.meta.dirname, "..");
const read = (...parts) => readFileSync(path.join(root, ...parts), "utf8");
const rules = read("blueprint", "files", "sandbox-tests.md");
const claudeMd = read("blueprint", "files", "claude-md");
const TARGET = ".claude/rules/sandbox-tests.md";

test("the starter holds each of the three rules", () => {
  assert.match(rules, /-c commit\.gpgsign=false/, "fixture commits switch signing off");
  assert.match(rules, /mktemp -d "\$\{TMPDIR:-\/tmp\}\/[^"]+\.XXXXXX"/, "mktemp takes a template under $TMPDIR");
  assert.match(rules, /NODE_USE_ENV_PROXY=1/, "the proxy variable is named");
  assert.match(rules, /never globally/, "and it is set on one command only");
});

test("the starter has no paths frontmatter, so Claude Code loads it at launch", () => {
  // code.claude.com/docs/en/memory, "Organize rules with .claude/rules/": a rule without `paths` loads at launch.
  assert.ok(!rules.startsWith("---"), "a frontmatter block could scope the rules to some paths only");
});

test("the starter adds no placeholder the owner would have to fill in", () => {
  assert.deepEqual(leftovers(rules, TARGET), []);
});

test("bootstrap writes it and the template sync manages it at the same path", () => {
  const bootstrap = JSON.parse(read("blueprint", "bootstrap.json"));
  const entry = bootstrap.starters.find((s) => s.from === "blueprint/files/sandbox-tests.md");
  assert.ok(entry, "bootstrap.json does not write the starter");
  assert.equal(entry.to, TARGET);
  assert.equal(entry.requires, undefined, "every new repository gets it, like the CLAUDE.md starter");
  const sync = JSON.parse(read("blueprint", "sync.json"));
  assert.deepEqual(sync.starters["sandbox-tests.md"], { mode: "managed", paths: [TARGET] });
});

test("the CLAUDE.md starter points at the rule file and no longer copies the rules", () => {
  assert.ok(claudeMd.includes(TARGET), "the CLAUDE.md starter does not name the rule file");
  assert.doesNotMatch(claudeMd, /commit\.gpgsign|NODE_USE_ENV_PROXY|XXXXXX/, "a second copy of a rule would drift from the synced one");
  assert.doesNotMatch(claudeMd, /^## Tests under the sandbox/m);
});
