// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// The `Claude settings: starter hooks` baseline item (tracker: M3L-316): bin/lib/hook-wiring.mjs, its command
// line, and check_claude_hooks taken out of apply-repo-baseline.sh and run under the script's own shell options
// with a gh that serves repository files, like baseline-plugin-scancode.test.mjs.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { covers, missingHooks, wants } from "../bin/lib/hook-wiring.mjs";

const root = path.join(import.meta.dirname, "..");
const STARTER_PATH = path.join(root, "blueprint", "files", "claude-settings.json");
const starter = JSON.parse(readFileSync(STARTER_PATH, "utf8"));
const clone = () => structuredClone(starter);
const hook = (name, extra = {}) => ({ type: "command", command: `node "$CLAUDE_PROJECT_DIR/.claude/hooks/${name}"`, ...extra });

test("matchers are read as the hooks reference describes them", () => {
  assert.equal(covers(undefined, "Bash"), true, "absent matches all");
  assert.equal(covers("", "Bash"), true, "empty matches all");
  assert.equal(covers("*", "Edit"), true, "* matches all");
  assert.equal(covers("Bash", "Bash"), true);
  assert.equal(covers("Bash", "BashOutput"), false, "a plain name is exact, not a prefix");
  assert.equal(covers("Write|Edit", "Edit"), true);
  assert.equal(covers("Write, Edit", "Edit"), true, "a comma list with spaces");
  assert.equal(covers("Write|Edit", "NotebookEdit"), false);
  assert.equal(covers("Edit.*", "NotebookEdit"), true, "a regex is unanchored");
  assert.equal(covers("^Edit$", "NotebookEdit"), false);
  assert.equal(covers("(", "Edit"), false, "a broken expression covers nothing");
});

test("the starter names its tools, and every one of its hook wants is listed", () => {
  const list = wants(starter);
  assert.ok(list.length >= 5);
  assert.ok(list.some((w) => w.tool === "NotebookEdit" && w.script === ".claude/hooks/guard-shared-checkout.mjs"));
  assert.ok(list.some((w) => w.tool === "Bash" && w.script === ".claude/hooks/guard-shared-checkout.mjs" && w.if === "Bash(git *)"));
  assert.throws(() => wants({ hooks: { PreToolUse: [{ matcher: ".*", hooks: [hook("x.mjs")] }] } }), /does not name its tools/);
});

test("the starter itself, and a repository that adds its own settings and hooks, pass", () => {
  assert.deepEqual(missingHooks(starter, starter), []);
  const mine = clone();
  mine.permissions = { allow: ["Bash(pnpm test)"] };
  mine.enabledPlugins = { "x@y": true };
  mine.hooks.PreToolUse[0].hooks.push(hook("guard-own.mjs"));
  mine.hooks.PostToolUse = [{ matcher: "Edit", hooks: [hook("verify-edit.sh")] }];
  assert.deepEqual(missingHooks(starter, mine), []);
});

test("matchers grouped another way still pass", () => {
  const split = clone();
  const writes = split.hooks.PreToolUse.find((g) => g.matcher === "Write|Edit|NotebookEdit");
  writes.matcher = "Write|Edit";
  split.hooks.PreToolUse.push({ matcher: "NotebookEdit", hooks: structuredClone(writes.hooks) });
  assert.deepEqual(missingHooks(starter, split), []);
  const regex = clone();
  regex.hooks.PreToolUse.find((g) => g.matcher === "Write|Edit|NotebookEdit").matcher = "Write|.*Edit";
  assert.deepEqual(missingHooks(starter, regex), []);
});

test("a hook wired more widely passes: no if, or a broader matcher", () => {
  const wide = clone();
  for (const group of wide.hooks.PreToolUse) for (const h of group.hooks) delete h.if;
  wide.hooks.PreToolUse[0].matcher = "*";
  assert.deepEqual(missingHooks(starter, wide), []);
});

test("a hook left out, or wired for fewer tools, is named", () => {
  const less = clone();
  less.hooks.PreToolUse[0].hooks = less.hooks.PreToolUse[0].hooks.filter((h) => !h.command.includes("require-signoff.sh"));
  assert.deepEqual(missingHooks(starter, less), ["PreToolUse Bash: .claude/hooks/require-signoff.sh"]);
  const narrow = clone();
  narrow.hooks.PreToolUse.find((g) => g.matcher === "Write|Edit|NotebookEdit").matcher = "Write|Edit";
  assert.deepEqual(missingHooks(starter, narrow), ["PreToolUse NotebookEdit: .claude/hooks/guard-shared-checkout.mjs"]);
});

/** The starter with every hook in exec form: `command` is the program and the script path sits in `args`. */
function execForm() {
  const settings = clone();
  for (const group of settings.hooks.PreToolUse) {
    group.hooks = group.hooks.map((h) => {
      const name = /\.claude\/hooks\/([\w.-]+)/.exec(h.command)[1];
      return { ...h, command: name.endsWith(".sh") ? "bash" : "node", args: [`\${CLAUDE_PROJECT_DIR}/.claude/hooks/${name}`] };
    });
  }
  return settings;
}

test("a hook in exec form passes: the script is read from args as well as command", () => {
  assert.deepEqual(missingHooks(starter, execForm()), []);
  const flagged = execForm();
  for (const group of flagged.hooks.PreToolUse) for (const h of group.hooks) h.args = ["--no-warnings", ...h.args, "--quiet"];
  assert.deepEqual(missingHooks(starter, flagged), [], "other arguments around the script");
  assert.deepEqual(wants(execForm()), wants(starter), "a starter in exec form asks for the same hooks");
});

test("a hook missing from an exec-form file is still named", () => {
  const less = execForm();
  const bash = less.hooks.PreToolUse.find((g) => g.matcher === "Bash");
  bash.hooks = bash.hooks.filter((h) => !h.args[0].endsWith("/require-signoff.sh"));
  assert.deepEqual(missingHooks(starter, less), ["PreToolUse Bash: .claude/hooks/require-signoff.sh"]);
  const swapped = execForm();
  swapped.hooks.PreToolUse.find((g) => g.matcher === "Bash").hooks.find((h) => h.command === "bash").args = ["${CLAUDE_PROJECT_DIR}/.claude/hooks/other.sh"];
  assert.deepEqual(missingHooks(starter, swapped), ["PreToolUse Bash: .claude/hooks/require-signoff.sh"]);
  for (const args of [undefined, [], [null, 1], "not a list"]) {
    const none = execForm();
    for (const group of none.hooks.PreToolUse) for (const h of group.hooks) h.args = args;
    assert.equal(missingHooks(starter, none).length, wants(starter).length, JSON.stringify(args));
  }
});

test("another if, another event, or switched-off hooks do not count", () => {
  const other = clone();
  for (const h of other.hooks.PreToolUse[0].hooks) if (h.command.includes("require-signoff.sh")) h.if = "Bash(git push --dry-run *)";
  assert.deepEqual(missingHooks(starter, other), ["PreToolUse Bash: .claude/hooks/require-signoff.sh"]);
  const moved = { hooks: { PostToolUse: starter.hooks.PreToolUse } };
  assert.equal(missingHooks(starter, moved).length, wants(starter).length);
  assert.deepEqual(missingHooks(starter, { ...clone(), disableAllHooks: true }), ["disableAllHooks is true, so no hook runs"]);
});

test("a file that is not a settings object is drift, never a crash", () => {
  assert.deepEqual(missingHooks(starter, []), ["the file is not a JSON object"]);
  assert.deepEqual(missingHooks(starter, null), ["the file is not a JSON object"]);
  assert.equal(missingHooks(starter, {}).length, wants(starter).length);
  assert.equal(missingHooks(starter, { hooks: { PreToolUse: "no" } }).length, wants(starter).length);
});

/** The command line, as the baseline runs it. */
function cli(args, input) {
  const r = spawnSync(process.execPath, [path.join(root, "bin", "lib", "hook-wiring.mjs"), ...args], { input, encoding: "utf8" });
  return { status: r.status, out: r.stdout, err: r.stderr };
}

test("the command exits 0 clean, 1 on drift or bad JSON, 2 on a usage error", () => {
  assert.equal(cli([STARTER_PATH], JSON.stringify(starter)).status, 0);
  const drift = cli([STARTER_PATH], "{}");
  assert.equal(drift.status, 1);
  assert.match(drift.out, /PreToolUse Bash: \.claude\/hooks\/require-signoff\.sh/);
  const bad = cli([STARTER_PATH], "{not json");
  assert.equal(bad.status, 1);
  assert.match(bad.out, /not valid JSON/);
  assert.equal(cli([], "{}").status, 2);
  assert.equal(cli([path.join(root, "no-such-file.json")], "{}").status, 2);
});

const lines = readFileSync(path.join(root, "bin", "apply-repo-baseline.sh"), "utf8").split("\n");

/** The text of `name() { ... }` as it is in the script. */
function definition(name) {
  const start = lines.findIndex((line) => line.startsWith(`${name}() {`));
  assert.ok(start >= 0, `${name}() is not in the script`);
  const end = lines.findIndex((line, i) => i > start && line === "}");
  return lines.slice(start, end + 1).join("\n");
}

/** Runs check_claude_hooks against a repository holding these files. */
function baseline(files, here = path.join(root, "blueprint")) {
  const dir = mkdtempSync(path.join(tmpdir(), "hook-wiring-"));
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    writeFileSync(path.join(dir, rel), text);
  }
  const program = `set -eEuo pipefail
trap 'exit 3' ERR
repo=monte3l/x mode=check ok=0 drift=0 skipped=0
here=${JSON.stringify(here)}
gh() {
  local file=${JSON.stringify(dir)}/"\${2#repos/monte3l/x/contents/}"
  [[ -f "$file" ]] || return 1
  base64 <"$file"
}
${definition("file_content")}
${definition("skip")}
${definition("check_claude_hooks")}
check_claude_hooks
echo "counts ok=$ok drift=$drift skipped=$skipped"
`;
  const r = spawnSync("bash", ["-c", program], { encoding: "utf8" });
  return { status: r.status, out: r.stdout, err: r.stderr };
}

test("the baseline item: OK, DRIFT with each missing hook, or SKIP with no settings file", () => {
  const clean = baseline({ ".claude/settings.json": JSON.stringify(starter) });
  assert.equal(clean.status, 0, clean.err);
  assert.match(clean.out, /^OK {5}Claude settings: starter hooks$/m);
  assert.match(clean.out, /counts ok=1 drift=0 skipped=0/);

  const less = clone();
  less.hooks.PreToolUse.pop();
  const drift = baseline({ ".claude/settings.json": JSON.stringify(less) });
  assert.equal(drift.status, 0, drift.err);
  assert.match(drift.out, /^DRIFT {2}Claude settings: starter hooks: PreToolUse Write: \.claude\/hooks\/guard-shared-checkout\.mjs;/m);
  assert.match(drift.out, /counts ok=0 drift=1 skipped=0/);

  const none = baseline({});
  assert.equal(none.status, 0, none.err);
  assert.match(none.out, /SKIP {3}Claude settings: starter hooks/);
  assert.match(none.out, /counts ok=0 drift=0 skipped=1/);
});

test("the baseline item exits 3 when the checker itself fails, never reporting OK or DRIFT", () => {
  // The real module beside a blueprint folder with no starter: it exits 2, which is a failed check, not drift.
  const tree = mkdtempSync(path.join(tmpdir(), "hook-wiring-bp-"));
  mkdirSync(path.join(tree, "bin", "lib"), { recursive: true });
  mkdirSync(path.join(tree, "blueprint"));
  writeFileSync(path.join(tree, "bin", "lib", "hook-wiring.mjs"), readFileSync(path.join(root, "bin", "lib", "hook-wiring.mjs")));
  const broken = baseline({ ".claude/settings.json": JSON.stringify(starter) }, path.join(tree, "blueprint"));
  assert.equal(broken.status, 3);
  assert.doesNotMatch(broken.out, /OK|DRIFT/);
  assert.match(broken.err, /hook-wiring\.mjs failed \(exit 2\)/);
});
