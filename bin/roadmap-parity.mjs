#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

/**
 * Compares each registered repository's ROADMAP with its issues and reports where
 * the two disagree (`bin/lib/roadmap-parity.mjs` has the rules, and
 * blueprint/tracking.md, "Entries", the convention they read).
 *
 *   node bin/roadmap-parity.mjs [--repos a,b] [--owner OWNER] [--check] [--public] [--findings FILE]
 *                               [--stale-days N] [--today YYYY-MM-DD]
 *
 * READ-ONLY toward every repository: it reads a ROADMAP and a list of issues
 * through `gh api` and writes nothing, except FILE under --findings. The
 * repositories are the ones in `blueprint/projects.json`, which is also where a
 * ROADMAP that is not `ROADMAP.md` is registered (`roadmap`).
 *
 * A run by hand prints every finding with its repository and entry. With --public
 * the output is safe to publish from the public repository: counts per rule and
 * in how many repositories, and nothing that names one. `freshness.yml` uses it,
 * because its issue, job summary and logs are readable by anyone. In a workflow
 * (GITHUB_ACTIONS=true) --public is implied, whatever the options: the output
 * and the --findings file are counts only, and an error names no repository.
 * With --findings, what was printed is also written to FILE, which is empty when
 * there is nothing: the tracking issue is closed on an empty file. With --check
 * the exit code is 1 when there are findings.
 *
 * It must not be able to report "nothing found" by failing quietly, because a
 * workflow closes its tracking issue on that. A repository whose ROADMAP or issues
 * cannot be read stops the run with exit 3. A repository that has no ROADMAP at
 * all is a finding (`missing`), not an error.
 *
 * Exit codes: 0 done (or no findings with --check), 1 findings (--check),
 * 2 usage or a missing tool, 3 a read failed.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { detailedSummary, parityFindings, publicSummary } from "./lib/roadmap-parity.mjs";

const root = path.resolve(import.meta.dirname, "..");
const NAME_RE = /^[A-Za-z0-9._][A-Za-z0-9._-]*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const USAGE = "usage: node bin/roadmap-parity.mjs [--repos a,b] [--owner OWNER] [--check] [--public] [--findings FILE] [--stale-days N] [--today YYYY-MM-DD]";
const fail = (code, message) => {
  console.error(`roadmap-parity: ${message}`);
  process.exit(code);
};

let owner = "monte3l";
let only = null;
let check = false;
let publicOutput = false;
let findingsFile = null;
let staleDays = 90;
let today = new Date().toISOString().slice(0, 10);
const args = process.argv.slice(2);
const value = (i) => {
  const next = args[i + 1];
  if (next === undefined || next.startsWith("-")) fail(2, `${args[i]} needs a value\n${USAGE}`);
  return next;
};
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--check") check = true;
  else if (args[i] === "--public") publicOutput = true;
  else if (args[i] === "--owner") owner = value(i++);
  else if (args[i] === "--repos") only = value(i++).split(",");
  else if (args[i] === "--findings") findingsFile = value(i++);
  else if (args[i] === "--stale-days") staleDays = Number(value(i++));
  else if (args[i] === "--today") today = value(i++);
  else fail(2, `cannot use "${args[i]}"\n${USAGE}`);
}
// In a workflow run the log of a public repository is readable by anyone. So a run there is always counts only,
// whatever the options, and an error there names no repository: a workflow edit that dropped --public must not
// be able to publish a name. This comes before every check that echoes one.
const redact = publicOutput || process.env.GITHUB_ACTIONS === "true";
if (redact) publicOutput = true;

if (!Number.isInteger(staleDays) || staleDays < 1) fail(2, `--stale-days needs a whole number of days, 1 or more\n${USAGE}`);
if (!DATE_RE.test(today)) fail(2, `--today needs YYYY-MM-DD\n${USAGE}`);
for (const name of [owner, ...(only ?? [])]) if (!NAME_RE.test(name)) fail(2, redact ? "a --owner or --repos value is not a valid name" : `not an owner or repository name: ${name}`);

const run = (argv) => execFileSync("gh", argv, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
try {
  run(["--version"]);
} catch {
  fail(2, "gh is required");
}

const projects = JSON.parse(readFileSync(path.join(root, "blueprint", "projects.json"), "utf8"));
for (const name of only ?? []) if (!projects.some((p) => p.repo === name)) fail(2, redact ? "a --repos value is not in blueprint/projects.json" : `${name} is not in blueprint/projects.json`);
const selected = projects.filter((p) => only === null || only.includes(p.repo));
if (selected.length === 0) fail(2, "no repository to look at");

const missing = (error) => /HTTP 404/.test(String(error.stderr ?? error.message));

/** A ROADMAP at the path the repository is registered with, or at either place the baseline looks. Null when it has none. */
function fetchRoadmap(project) {
  const candidates = [...new Set([project.roadmap ?? "ROADMAP.md", "ROADMAP.md", "docs/ROADMAP.md"])];
  for (const candidate of candidates) {
    try {
      return Buffer.from(run(["api", `repos/${owner}/${project.repo}/contents/${candidate}`, "--jq", ".content"]).trim(), "base64").toString("utf8");
    } catch (error) {
      if (!missing(error)) throw error;
    }
  }
  return null;
}

/** Every issue of a repository, open and closed, without its pull requests. A failed listing throws. */
function fetchIssues(repo) {
  const out = run(["api", "--paginate", `repos/${owner}/${repo}/issues?state=all&per_page=100`, "--jq", ".[] | select(.pull_request | not) | {number, state, type: (.type.name // null)} | @json"]);
  return out.split("\n").filter(Boolean).map((line) => JSON.parse(line));
}

const fetched = new Map(); // repo name -> { roadmap, issues }
try {
  for (const project of selected) fetched.set(project.repo, { roadmap: fetchRoadmap(project), issues: fetchIssues(project.repo) });
} catch (error) {
  fail(3, redact ? "a repository could not be read (run it by hand for the detail)" : `could not read a repository: ${String(error.stderr ?? error.message).trim()}`);
}

// A link to another repository of the organization is judged only when that repository was read this run.
const stateOf = (repo, number) => fetched.get(repo)?.issues.find((issue) => issue.number === number)?.state ?? null;

const findings = selected.flatMap((project) => {
  const { roadmap, issues } = fetched.get(project.repo);
  return parityFindings({ repo: project.repo, owner, roadmap, issues, stateOf, today, staleDays });
});

const publicText = publicSummary(findings, selected.length);
const text = publicOutput ? publicText : detailedSummary(findings) + (findings.length > 0 ? `\n${publicText}` : "");
process.stdout.write(text === "" ? `no findings in ${selected.length} repositories\n` : text);
if (findingsFile !== null) writeFileSync(findingsFile, publicOutput ? publicText : detailedSummary(findings));
process.exitCode = check && findings.length > 0 ? 1 : 0;
