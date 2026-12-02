#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

/**
 * Lists what the private tracker should hold from each registered repository's
 * public documents, as JSON (`bin/lib/tracker-entries.mjs` has the rules). The
 * `triaging-tracker` skill reads it and compares it with Jira.
 *
 *   node bin/tracker-entries.mjs [--repos a,b] [--owner OWNER]
 *
 * READ-ONLY: it reads a ROADMAP, a SECURITY.md and the open issues through
 * `gh api` and writes nothing. The repositories are the ones in
 * `blueprint/projects.json`, which is also where a ROADMAP that is not
 * `ROADMAP.md` is registered (`roadmap`).
 *
 * The output holds titles, so it is for a person at a terminal. It refuses to
 * run in a workflow (GITHUB_ACTIONS=true), because that log is public here and
 * the policy for public output is counts only.
 *
 * A repository whose files cannot be read stops the run with exit 3: an empty
 * list must never mean "could not look". A repository with no ROADMAP or no
 * SECURITY.md is reported in its `missing` list, not an error.
 *
 * Exit codes: 0 done, 2 usage, a missing tool or a workflow run, 3 a read failed.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { roadmapPaths } from "./lib/roadmap.mjs";
import { issueItems, roadmapItems, securityItems } from "./lib/tracker-entries.mjs";

const root = path.resolve(import.meta.dirname, "..");
const NAME_RE = /^[A-Za-z0-9._][A-Za-z0-9._-]*$/;
const USAGE = "usage: node bin/tracker-entries.mjs [--repos a,b] [--owner OWNER]";
const fail = (code, message) => {
  console.error(`tracker-entries: ${message}`);
  process.exit(code);
};

if (process.env.GITHUB_ACTIONS === "true") fail(2, "this prints titles, so it does not run in a workflow: run it by hand");

let owner = "monte3l";
let only = null;
const args = process.argv.slice(2);
const value = (i) => {
  const next = args[i + 1];
  if (next === undefined || next.startsWith("-")) fail(2, `${args[i]} needs a value\n${USAGE}`);
  return next;
};
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--owner") owner = value(i++);
  else if (args[i] === "--repos") only = value(i++).split(",");
  else fail(2, `cannot use "${args[i]}"\n${USAGE}`);
}
for (const name of [owner, ...(only ?? [])]) if (!NAME_RE.test(name)) fail(2, `not an owner or repository name: ${name}`);

const run = (argv) => execFileSync("gh", argv, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
try {
  run(["--version"]);
} catch {
  fail(2, "gh is required");
}

const projects = JSON.parse(readFileSync(path.join(root, "blueprint", "projects.json"), "utf8"));
for (const name of only ?? []) if (!projects.some((p) => p.repo === name)) fail(2, `${name} is not in blueprint/projects.json`);
const selected = projects.filter((p) => only === null || only.includes(p.repo));
if (selected.length === 0) fail(2, "no repository to look at");

const missing = (error) => /HTTP 404/.test(String(error.stderr ?? error.message));

/** The first of `candidates` that exists in the repository, with its text. Null when none does. */
function fetchFirst(repo, candidates) {
  for (const candidate of candidates) {
    try {
      return Buffer.from(run(["api", `repos/${owner}/${repo}/contents/${candidate}`, "--jq", ".content"]).trim(), "base64").toString("utf8");
    } catch (error) {
      if (!missing(error)) throw error;
    }
  }
  return null;
}

/** The open issues of a repository, without its pull requests. A failed listing throws. */
function fetchOpenIssues(repo) {
  const out = run(["api", "--paginate", `repos/${owner}/${repo}/issues?state=open&per_page=100`, "--jq", ".[] | select(.pull_request | not) | {number, title, type: (.type.name // null)} | @json"]);
  return out.split("\n").filter(Boolean).map((line) => JSON.parse(line));
}

const repos = [];
try {
  for (const project of selected) {
    const roadmap = fetchFirst(project.repo, roadmapPaths(project));
    const security = fetchFirst(project.repo, ["SECURITY.md", ".github/SECURITY.md", "docs/SECURITY.md"]);
    const missingFiles = [roadmap === null ? "ROADMAP.md" : null, security === null ? "SECURITY.md" : null].filter(Boolean);
    repos.push({
      repo: project.repo,
      missing: missingFiles,
      items: [
        ...(roadmap === null ? [] : roadmapItems(roadmap, project.repo)),
        ...(security === null ? [] : securityItems(security, project.repo)),
        ...issueItems(fetchOpenIssues(project.repo), project.repo),
      ],
    });
  }
} catch (error) {
  fail(3, `could not read a repository: ${String(error.stderr ?? error.message).trim()}`);
}

process.stdout.write(`${JSON.stringify({ owner, repos }, null, 2)}\n`);
