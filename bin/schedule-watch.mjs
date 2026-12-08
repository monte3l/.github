#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

/**
 * Reports the scheduled workflows of this repository that GitHub did not run: a cron time that passed with no
 * `schedule` run after it, or a workflow that is no longer active (GitHub disables the schedules of a public
 * repository after 60 days without activity). The rules are in `bin/lib/schedule-watch.mjs`.
 *
 *   node bin/schedule-watch.mjs [--repo OWNER/REPO] [--grace-hours N] [--now ISO-TIME] [--findings FILE]
 *
 * READ-ONLY: it reads `.github/workflows/*.yml` from the checkout and the workflow list and runs through
 * `gh api`, and writes nothing except FILE under --findings (empty when there is nothing, which closes the
 * tracking issue). It prints one line per finding: `MISSED  file  expected TIME` or `DISABLED  file  state`.
 * The names are this repository's own workflow files, which are public anyway, and nothing about any other
 * repository.
 *
 * It must not report "nothing found" by failing quietly, because the workflow closes its issue on that: a
 * failed read stops the run with exit 3.
 *
 * Exit codes: 0 nothing missed, 1 findings, 2 usage or a missing tool, 3 a read failed.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { cronsIn, judge } from "./lib/schedule-watch.mjs";

const root = path.resolve(import.meta.dirname, "..");
const USAGE = "usage: node bin/schedule-watch.mjs [--repo OWNER/REPO] [--grace-hours N] [--now ISO-TIME] [--findings FILE]";
const fail = (code, message) => {
  console.error(`schedule-watch: ${message}`);
  process.exit(code);
};

let repo = process.env.GITHUB_REPOSITORY ?? "monte3l/.github";
let graceHours = 24;
let now = new Date();
let findingsFile = null;
const args = process.argv.slice(2);
const value = (i) => {
  const next = args[i + 1];
  if (next === undefined || next.startsWith("-")) fail(2, `${args[i]} needs a value\n${USAGE}`);
  return next;
};
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--repo") repo = value(i++);
  else if (args[i] === "--grace-hours") graceHours = Number(value(i++));
  else if (args[i] === "--now") now = new Date(value(i++));
  else if (args[i] === "--findings") findingsFile = value(i++);
  else fail(2, `cannot use "${args[i]}"\n${USAGE}`);
}
if (!/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(repo)) fail(2, `not a repository: ${repo}`);
if (!(graceHours > 0)) fail(2, `--grace-hours needs a number above 0\n${USAGE}`);
if (Number.isNaN(now.getTime())) fail(2, `--now needs an ISO time\n${USAGE}`);

const run = (argv) => execFileSync("gh", argv, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
try {
  run(["--version"]);
} catch {
  fail(2, "gh is required");
}

const dir = path.join(root, ".github", "workflows");
const scheduled = readdirSync(dir)
  .filter((name) => /\.ya?ml$/.test(name))
  .map((file) => ({ file, crons: cronsIn(readFileSync(path.join(dir, file), "utf8")) }))
  .filter(({ crons }) => crons.length > 0);

const findings = [];
try {
  for (const { file, crons } of scheduled) {
    const workflow = JSON.parse(run(["api", `repos/${repo}/actions/workflows/${file}`, "--jq", "{state, created_at}"]));
    const last = run(["api", `repos/${repo}/actions/workflows/${file}/runs?event=schedule&per_page=1`, "--jq", ".workflow_runs[0].created_at // empty"]).trim();
    const finding = judge({ file, crons, state: workflow.state, createdAt: workflow.created_at, lastScheduledRun: last || null }, now, graceHours);
    if (finding) findings.push(finding);
  }
} catch (error) {
  fail(3, `could not read the workflow runs: ${String(error.stderr ?? error.message).trim()}`);
}

const lines = findings.map(({ kind, file, detail }) => `${kind.padEnd(9)}${file}  ${detail}`);
const text = lines.length ? `${lines.join("\n")}\n` : "";
process.stdout.write(text || `ok  ${scheduled.length} scheduled workflows ran on time\n`);
if (findingsFile) writeFileSync(findingsFile, text);
process.exit(findings.length ? 1 : 0);
