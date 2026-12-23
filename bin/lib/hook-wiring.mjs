// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

/**
 * Checks that a repository's `.claude/settings.json` still wires every hook the
 * starter `blueprint/files/claude-settings.json` wires, for the same events and
 * tools, without asking for the file to be a copy. Each repository adds its own
 * plugins, permissions and hooks, and groups the matchers its own way, so the
 * template sync can never refresh this file: a copy would wipe that work. This
 * is the `Claude settings: starter hooks` baseline item (tracker: M3L-316).
 *
 * The starter is read as a list of (event, tool, hook script, `if`) wants. A
 * repository meets one when a handler in the same event names the same script
 * (`.claude/hooks/NAME` anywhere in its `command` or `args`), under a matcher
 * that covers the tool, and with no `if` or the starter's own `if`. Another `if` could run
 * the hook on fewer calls, so it does not count. A repository may wire a hook
 * more widely (a broader matcher, no `if`) and still pass.
 *
 * Matchers follow Claude Code's hooks reference (code.claude.com/docs/en/hooks,
 * "Matcher patterns"): empty, `*` or absent matches every tool; a value of only
 * letters, digits, `_`, `-`, spaces, `,` and `|` is a list of exact names split
 * on `|` or `,`; anything else is an unanchored JavaScript regular expression.
 *
 * As a command: `node bin/lib/hook-wiring.mjs STARTER < settings.json` prints
 * each unmet want on stdout and exits 0 when none is missing, 1 when one is (or
 * the repository's file is not a JSON object), 2 on a usage error or a starter
 * it cannot read.
 */
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

// `import.meta.url` is symlink-resolved and percent-encoded, `process.argv[1]`
// is neither, so comparing them as strings is false under a symlinked or spaced
// path: the command would then print nothing and read as clean.
function isEntryPoint() {
  try {
    return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

const LIST_RE = /^[A-Za-z0-9_\-\s,|]*$/;
const SCRIPT_RE = /\.claude\/hooks\/[A-Za-z0-9_.\-/]+/;

/**
 * Whether a matcher covers a tool name.
 *
 * @param {unknown} matcher
 * @param {string} tool
 * @returns {boolean}
 */
export function covers(matcher, tool) {
  if (matcher === undefined || matcher === null || matcher === "" || matcher === "*") return true;
  if (typeof matcher !== "string") return false;
  if (LIST_RE.test(matcher)) return matcher.split(/[|,]/).map((name) => name.trim()).includes(tool);
  try {
    return new RegExp(matcher).test(tool);
  } catch {
    // Claude Code cannot use a matcher that is not a valid expression either.
    return false;
  }
}

/**
 * The hook script a handler runs, as `.claude/hooks/NAME`, or null. It is in
 * `command` (shell form), or in `args` when `command` is only the program (exec form).
 *
 * @param {unknown} handler
 * @returns {string | null}
 */
function scriptOf(handler) {
  if (handler === null || typeof handler !== "object" || typeof handler.command !== "string") return null;
  const args = Array.isArray(handler.args) ? handler.args.filter((arg) => typeof arg === "string") : [];
  for (const part of [handler.command, ...args]) {
    const script = SCRIPT_RE.exec(part)?.[0];
    if (script) return script;
  }
  return null;
}

/**
 * Every (event, group, handler) of a settings object, skipping shapes that are not lists.
 *
 * @param {any} settings
 * @returns {Array<{ event: string, matcher: unknown, handler: any }>}
 */
function handlers(settings) {
  const out = [];
  const hooks = settings?.hooks;
  if (hooks === null || typeof hooks !== "object") return out;
  for (const [event, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups)) continue;
    for (const group of groups) {
      if (group === null || typeof group !== "object" || !Array.isArray(group.hooks)) continue;
      for (const handler of group.hooks) out.push({ event, matcher: group.matcher, handler });
    }
  }
  return out;
}

/**
 * What the starter asks for. Its matchers must be plain lists, so the tools can
 * be named: a starter with a regex matcher is a mistake here, not in a repository.
 *
 * @param {any} starter blueprint/files/claude-settings.json
 * @returns {Array<{ event: string, tool: string, script: string, if: string | undefined }>}
 */
export function wants(starter) {
  const out = [];
  for (const { event, matcher, handler } of handlers(starter)) {
    const script = scriptOf(handler);
    if (script === null) continue;
    if (typeof matcher !== "string" || matcher === "" || matcher === "*" || !LIST_RE.test(matcher)) {
      throw new Error(`the starter wires ${script} under the matcher ${JSON.stringify(matcher)}, which does not name its tools`);
    }
    for (const tool of matcher.split(/[|,]/).map((name) => name.trim()).filter(Boolean)) {
      out.push({ event, tool, script, if: typeof handler.if === "string" ? handler.if : undefined });
    }
  }
  return out;
}

/**
 * The starter's wants a repository's settings do not meet, one line each.
 *
 * @param {any} starter blueprint/files/claude-settings.json, parsed
 * @param {unknown} settings the repository's .claude/settings.json, parsed
 * @returns {string[]}
 */
export function missingHooks(starter, settings) {
  if (settings === null || typeof settings !== "object" || Array.isArray(settings)) return ["the file is not a JSON object"];
  const problems = [];
  if (settings.disableAllHooks === true) problems.push("disableAllHooks is true, so no hook runs");
  const theirs = handlers(settings).map((entry) => ({ ...entry, script: scriptOf(entry.handler) }));
  for (const want of wants(starter)) {
    const met = theirs.some(
      (entry) =>
        entry.event === want.event &&
        entry.script === want.script &&
        covers(entry.matcher, want.tool) &&
        (entry.handler.if === undefined || entry.handler.if === want.if),
    );
    if (!met) problems.push(`${want.event} ${want.tool}${want.if ? ` (if ${want.if})` : ""}: ${want.script}`);
  }
  return problems;
}

/** The command line. Kept apart from the checks so a test can call it without a process. */
async function main(argv) {
  if (argv.length !== 1) {
    process.stderr.write("usage: node bin/lib/hook-wiring.mjs STARTER < .claude/settings.json\n");
    return 2;
  }
  let starter;
  try {
    starter = JSON.parse(readFileSync(argv[0], "utf8"));
    wants(starter);
  } catch (error) {
    process.stderr.write(`hook-wiring: cannot read the starter: ${error.message}\n`);
    return 2;
  }
  let text = "";
  for await (const chunk of process.stdin) text += chunk;
  let settings;
  try {
    settings = JSON.parse(text);
  } catch {
    process.stdout.write("the file is not valid JSON\n");
    return 1;
  }
  const problems = missingHooks(starter, settings);
  for (const problem of problems) process.stdout.write(`${problem}\n`);
  return problems.length === 0 ? 0 : 1;
}

if (isEntryPoint()) process.exitCode = await main(process.argv.slice(2));
