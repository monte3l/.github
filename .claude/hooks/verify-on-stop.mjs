#!/usr/bin/env node
/**
 * Stop hook: the verification loop. When the turn leaves uncommitted changes
 * under paths whose files must move together (blueprint, scripts, templates,
 * the knowledge wiki, the site config, the org profile, the issue forms), run
 * `bin/check.mjs` (which runs every parity module) and only the test
 * files mapped from the changed paths. Exit 2 feeds the output back so Claude
 * fixes it before stopping.
 *
 * It runs at the end of a turn, not after each edit: a parity pair fails
 * between the first edit and the second. Claude Code overrides a Stop hook
 * after 8 consecutive blocks with no tool call, so a loop cannot run away.
 * The tests ride on the same cap; the full suite (about a minute) stays a
 * pre-PR step in `creating-prs`.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

// `import.meta.url` is symlink-resolved and percent-encoded, `process.argv[1]`
// is neither, so comparing them as strings is false under a symlinked or spaced
// path: the hook would never run and silently fail open (exit 0).
function isEntryPoint() {
  try {
    return fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

/** Paths whose changes trigger `bin/check.mjs`: any Markdown, as it checks every file's links and emphasis. */
const COUPLED = [
  /^blueprint\//,
  /^bin\//,
  /^workflow-templates\//,
  /^knowledge\//,
  /^docs\.config\.mjs$/,
  /^\.github\/ISSUE_TEMPLATE\//,
  /\.md$/,
];

/** Changed-path pattern → test files under tests/. */
const TESTS = [
  [/^bin\/check\.mjs$|^bin\/lib\/(markdown-checks|parity)\.mjs$/, ["check"]],
  [/^blueprint\/(bootstrap\.json|files\/)|^bin\/lib\/bootstrap\.mjs$|^bin\/bootstrap-parity\.mjs$/, ["bootstrap-parity", "bootstrap-render"]],
  [/^knowledge\/|^bin\/knowledge-|^bin\/lib\/knowledge(-claims)?\.mjs$|^\.claude\/workflows\/knowledge-claims\.js$/, ["knowledge-parity", "knowledge-report", "knowledge-claims"]],
  [/^blueprint\/sync\.json$|^bin\/(lib\/)?template-sync|^bin\/sync-parity\.mjs$|^workflow-templates\//, ["template-sync", "sync-parity"]],
  // What the public repository publishes from these must stay counts only.
  [/^\.github\/workflows\/(freshness|template-sync)\.yml$|^bin\/template-sync(-pr\.sh|\.mjs)$/, ["freshness-public", "sync-log-public"]],
  // The ROADMAP parser, the parity check against issues, the policy they read, and the job that runs it:
  // "roadmap" is a prefix, so it runs roadmap.test.mjs and roadmap-parity.test.mjs.
  [/^bin\/(lib\/)?roadmap(-parity)?\.mjs$|^blueprint\/tracking\.md$|^\.github\/workflows\/freshness\.yml$/, ["roadmap"]],
  // The required checks in the main ruleset against the places blueprint/README.md lists them. bin/check.mjs
  // does not read those, so only this test notices when one of them drifts.
  [/^blueprint\/(README\.md|rulesets\/main-branch\.json)$|^tests\/ruleset-docs-parity\.test\.mjs$/, ["ruleset-docs-parity"]],
  // The answer sync, its tracking issue and its public run page, and the environment it runs in.
  [/^bin\/(lib\/)?bestpractices|^\.github\/workflows\/bestpractices-sync\.yml$|^\.github\/environments\.json$/, ["bestpractices-", "environments-listed"]],
  [/^bin\/new-repo\.sh$/, ["new-repo"]],
  // The ratchets over the shell scripts: no bare `mktemp` (the sandbox refuses the directory it picks on macOS) and
  // no new `< <(...)` that hides a failed call. Only CI would otherwise find a new site.
  // Only the folders the two ratchets scan: bin, bin/lib and tests.
  [/^(bin|bin\/lib|tests)\/[^/]+\.sh$/, ["shell-mktemp-template", "shell-process-substitution"]],
  // A test that makes a git commit must switch signing off, or the sandbox (no gpg) fails it on a machine with commit.gpgsign on.
  [/^tests\/[^/]+\.test\.mjs$/, ["fixture-git-signing"]],
  // The managed hooks, their generator, and the settings they are embedded in. "managed-" is a prefix, so it
  // runs managed-hook.test.mjs and managed-settings.test.mjs.
  [/^blueprint\/claude\/|^bin\/managed-hook\.mjs$/, ["guard-git-options", "guard-repo-scope", "managed-"]],
  // The guard starters in blueprint/files/ and the push guard's helper are copies of, or used by, the hooks.
  [/^\.claude\/hooks\/|^bin\/lib\/signed-range\.mjs$|^blueprint\/files\//, ["harness-"]],
];

export function plan(changed) {
  const check = changed.some((f) => COUPLED.some((re) => re.test(f)));
  const names = new Set();
  for (const f of changed) for (const [re, list] of TESTS) if (re.test(f)) list.forEach((n) => names.add(n));
  return { check, names: [...names] };
}

/** Resolve names ("harness-" is a prefix) to existing test files. */
export function testFiles(root, names) {
  const dir = path.join(root, "tests");
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".test.mjs") && names.some((n) => f.startsWith(n)))
    .map((f) => path.join("tests", f));
}

function changedFiles(root) {
  const r = spawnSync("git", ["-C", root, "status", "--porcelain", "-uall"], { encoding: "utf8" });
  if (r.status !== 0) return [];
  return r.stdout
    .split("\n")
    .filter(Boolean)
    .map((l) => l.slice(3).replace(/^.* -> /, "").replace(/^"|"$/g, ""));
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

if (isEntryPoint()) {
  let input = {};
  try {
    input = JSON.parse(await readStdin());
  } catch {
    process.exit(0);
  }
  const cwd = input.cwd ?? process.cwd();
  const top = spawnSync("git", ["-C", cwd, "rev-parse", "--show-toplevel"], { encoding: "utf8" });
  if (top.status !== 0) process.exit(0);
  const root = top.stdout.trim();

  const { check, names } = plan(changedFiles(root));
  const failures = [];
  const checker = "bin/check.mjs";
  if (check && fs.existsSync(path.join(root, checker))) {
    const r = spawnSync("node", [checker], { cwd: root, encoding: "utf8", timeout: 120000 });
    if (r.status !== 0) failures.push(`node ${checker} failed:\n${(r.stdout + r.stderr).trim()}`);
  }
  // While the repository still has a docs site, the kit's gate adds the rules only a site has (every Markdown
  // file a page or excluded, the agent copies). It goes when docs.config.mjs does.
  const kit = "design/source/docs-kit/build.mjs";
  if (check && fs.existsSync(path.join(root, "docs.config.mjs")) && fs.existsSync(path.join(root, kit))) {
    const r = spawnSync("node", [kit, "--check"], { cwd: root, encoding: "utf8", timeout: 120000 });
    if (r.status !== 0) failures.push(`node ${kit} --check failed:\n${(r.stdout + r.stderr).trim()}`);
  }
  const files = testFiles(root, names);
  if (files.length > 0) {
    const r = spawnSync("node", ["--test", ...files], { cwd: root, encoding: "utf8", timeout: 240000 });
    if (r.status !== 0) failures.push(`node --test ${files.join(" ")} failed:\n${(r.stdout + r.stderr).trim().slice(-3000)}`);
  }
  if (failures.length > 0) {
    process.stderr.write(`Verification failed before stopping. Fix it, then finish.\n\n${failures.join("\n\n")}\n`);
    process.exit(2);
  }
}
