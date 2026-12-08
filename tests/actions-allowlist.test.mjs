// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// Every `uses:` in the workflow templates and in this repository's workflows against the org's allowed
// actions, as recorded in blueprint/actions.json (`allowed_actions`). An action the org policy does not allow
// does not fail a check: the run ends in a startup failure with no jobs, after the workflow has merged
// (dependabot/fetch-metadata on 2026-12-06, tracker: M3L-221). This test moves that failure to the pull
// request that adds the `uses:`. It reads the recorded list, not the live setting, which needs an org owner:
// the README row under "Organization settings, as last checked" says how to compare the two.
// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const root = path.join(import.meta.dirname, "..");
const policy = JSON.parse(readFileSync(path.join(root, "blueprint", "actions.json"), "utf8")).allowed_actions;
const ORG = "monte3l";
// Actions created by GitHub live in these two organizations (docs.github.com, "Disabling or limiting GitHub
// Actions for your organization", "Allow actions created by GitHub").
const GITHUB_OWNERS = new Set(["actions", "github"]);

/** A policy pattern as a regular expression: `*` matches any run of characters, the rest is literal. */
const patternRegExp = (pattern) =>
  new RegExp(`^${pattern.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\/]/g, "\\$&")).join(".*")}$`);

/**
 * Whether the policy allows `ref` (`owner/repo[/path]@version`). Local actions (`./`) are always allowed.
 * A `!` pattern blocks, and a block wins over an allow.
 */
function allowed(ref, { github_owned_allowed, patterns_allowed }) {
  if (ref.startsWith("./")) return true;
  if (ref.startsWith("docker://")) return false;
  const owner = ref.split("/")[0];
  const blocks = patterns_allowed.filter((p) => p.startsWith("!")).map((p) => patternRegExp(p.slice(1)));
  if (blocks.some((re) => re.test(ref))) return false;
  if (owner === ORG) return true;
  if (github_owned_allowed && GITHUB_OWNERS.has(owner)) return true;
  return patterns_allowed.filter((p) => !p.startsWith("!")).some((p) => patternRegExp(p).test(ref));
}

/** The `uses:` values in a workflow file's text, without quotes or a trailing comment. */
function usesIn(text) {
  const found = [];
  for (const line of text.split("\n")) {
    const match = line.match(/^\s*(?:-\s+)?uses:\s*["']?([^\s"'#]+)/);
    if (match) found.push(match[1]);
  }
  return found;
}

const workflowFiles = [
  ...readdirSync(path.join(root, "workflow-templates")).map((name) => path.join("workflow-templates", name)),
  ...readdirSync(path.join(root, ".github", "workflows")).map((name) => path.join(".github", "workflows", name)),
].filter((file) => /\.ya?ml$/.test(file));

const uses = workflowFiles.flatMap((file) =>
  usesIn(readFileSync(path.join(root, file), "utf8")).map((ref) => ({ file, ref })),
);

test("the allowlist is recorded and the workflows use actions, so the comparison below is not empty", () => {
  assert.ok(Array.isArray(policy?.patterns_allowed), "blueprint/actions.json has no allowed_actions.patterns_allowed");
  assert.ok(uses.length >= 50, `only ${uses.length} uses: lines found`);
});

test("every action the workflows and templates use is allowed by the org policy", () => {
  const blocked = uses.filter(({ ref }) => !allowed(ref, policy)).map(({ file, ref }) => `${file}: ${ref}`);
  assert.deepEqual(
    blocked,
    [],
    "add a pattern to allowed_actions in blueprint/actions.json, and ask an org owner to allow it in the org settings before this merges",
  );
});

test("the README's allowed actions row names exactly the recorded patterns", () => {
  const readme = readFileSync(path.join(root, "blueprint", "README.md"), "utf8");
  // The row under "Organization settings, as last checked" (the release section has its own "Allowed actions" row).
  const section = readme.slice(readme.indexOf("### Organization settings, as last checked"));
  const row = section.split("\n").find((line) => line.startsWith("| Allowed actions |"));
  assert.ok(readme.includes("### Organization settings, as last checked") && row, "blueprint/README.md has no 'Allowed actions' row under 'Organization settings, as last checked'");
  const listed = [...row.split("|")[2].matchAll(/`([^`]+)`/g)].map((m) => m[1]).filter((name) => name.includes("/"));
  assert.deepEqual([...new Set(listed)].sort(), [...policy.patterns_allowed].sort());
});

test("the matcher follows GitHub's pattern rules", () => {
  const p = { github_owned_allowed: true, patterns_allowed: ["acme/tool@*", "acme/kit/*", "space*/*", "!space-org/bad@*"] };
  assert.equal(allowed("acme/tool@0123456789abcdef0123456789abcdef01234567", p), true);
  assert.equal(allowed("acme/tool/sub@v1", p), false, "an @* pattern does not reach a sub-path action");
  assert.equal(allowed("acme/kit/sub@v1", p), true);
  assert.equal(allowed("acme/kit@v1", p), false, "a /* pattern does not cover the repository root");
  assert.equal(allowed("space-org/good@v1", p), true);
  assert.equal(allowed("space-org/bad@v1", p), false, "a ! pattern blocks");
  assert.equal(allowed("actions/checkout@v6", p), true);
  assert.equal(allowed("actions/checkout@v6", { ...p, github_owned_allowed: false }), false);
  assert.equal(allowed("monte3l/.github/.github/workflows/x.yml@main", p), true);
  assert.equal(allowed("./.github/actions/local", p), true);
  assert.equal(allowed("jdx/mise-action@v2", p), false);
  assert.equal(allowed("docker://alpine:3", p), false);
});

test("the parser finds a uses: in a step, a job and a quoted value, and skips comments", () => {
  const text = [
    "jobs:",
    "  call:",
    "    uses: monte3l/.github/.github/workflows/x.yml@main",
    "  build:",
    "    steps:",
    "      - uses: actions/checkout@abc # v6",
    "      - name: q",
    "        uses: 'pnpm/action-setup@def'",
    "      # uses: not/this@v1",
  ].join("\n");
  assert.deepEqual(usesIn(text), [
    "monte3l/.github/.github/workflows/x.yml@main",
    "actions/checkout@abc",
    "pnpm/action-setup@def",
  ]);
});
