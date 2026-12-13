// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// The CLAUDE.md starter carries the three sandbox-safe test rules from blueprint/README.md, "Sandbox
// prerequisites" (tracker: M3L-168), so a new repository's tests work under the managed sandbox from the start.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { leftovers } from "../bin/lib/bootstrap.mjs";

const root = path.join(import.meta.dirname, "..");
const starter = readFileSync(path.join(root, "blueprint", "files", "claude-md"), "utf8");
const section = starter.split(/^## /m).find((part) => part.startsWith("Tests under the sandbox"));

test("the starter has a section on tests under the sandbox", () => {
  assert.ok(section, "no '## Tests under the sandbox' section in blueprint/files/claude-md");
});

test("the section holds each of the three rules", () => {
  assert.match(section, /-c commit\.gpgsign=false/, "fixture commits switch signing off");
  assert.match(section, /mktemp -d "\$\{TMPDIR:-\/tmp\}\/[^"]+\.XXXXXX"/, "mktemp takes a template under $TMPDIR");
  assert.match(section, /NODE_USE_ENV_PROXY=1/, "the proxy variable is named");
  assert.match(section, /never globally/, "and it is set on one command only");
});

test("the section adds no placeholder the owner would have to fill in", () => {
  assert.deepEqual(leftovers(`## ${section}`, ".claude/CLAUDE.md"), []);
});
