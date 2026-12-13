// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

/**
 * The rules behind bin/waiting-deployments.mjs: which workflow runs across the organization wait on a
 * deployment review, which of them a newer run has superseded, and the two texts made from the list (a
 * counts-only job summary, because this repository is public, and the Slack message with one line per run).
 * Everything here is a pure function of the API answers, except `collect` and `main`, which take the
 * `fetch` to use, so the tests replay recorded answers. tracker: M3L-309
 */
import { createHash } from "node:crypto";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import process from "node:process";

const API = "https://api.github.com";
const DAY = 24 * 60 * 60 * 1000;
/** A run waiting this long is marked old. */
export const OLD_DAYS = 7;
/** GitHub fails a job that has waited on its reviewers this long (docs.github.com, "Deployments and environments" and "Actions limits"). */
export const LIMIT_DAYS = 30;
/** The most run lines one Slack message carries; the rest is a count. */
export const MAX_LINES = 40;

/** An API call that did not answer 2xx, or answered something that is not JSON. */
export class ApiError extends Error {}

/**
 * A GET-only client. It never throws a message holding the path, because the job log is public.
 *
 * @param {string} token
 * @param {typeof fetch} fetchImpl
 */
export function client(token, fetchImpl = fetch) {
  return async (path) => {
    let res;
    try {
      res = await fetchImpl(`${API}${path}`, {
        headers: {
          accept: "application/vnd.github+json",
          authorization: `Bearer ${token}`,
          "x-github-api-version": "2022-11-28",
          "user-agent": "monte3l-waiting-deployments",
        },
      });
    } catch {
      throw new ApiError("a GitHub API call could not connect");
    }
    if (!res.ok) throw new ApiError(`a GitHub API call answered HTTP ${res.status}`);
    try {
      return await res.json();
    } catch {
      throw new ApiError("a GitHub API call answered something that is not JSON");
    }
  };
}

/**
 * Every public repository of the owner that the App's installation reaches and that is not archived or
 * disabled. It asks the installation, not the organization's list, so a repository the token cannot read is
 * never called; installed on all repositories, the App covers a new one without an edit here.
 *
 * @param {(path: string) => Promise<any>} get
 * @param {string} owner
 * @returns {Promise<string[]>}
 */
export async function listRepos(get, owner) {
  const names = [];
  for (let page = 1; ; page++) {
    const answer = await get(`/installation/repositories?per_page=100&page=${page}`);
    const batch = answer?.repositories;
    if (!Array.isArray(batch)) throw new ApiError("the repository list has no repositories");
    for (const repo of batch) {
      if (repo?.owner?.login?.toLowerCase() === owner.toLowerCase() && !repo.private && !repo.archived && !repo.disabled) names.push(repo.name);
    }
    if (batch.length < 100) return names.sort();
  }
}

/**
 * The waiting runs of every repository with their pending deployments: one entry per run.
 *
 * @param {(path: string) => Promise<any>} get
 * @param {string} owner
 * @returns {Promise<{ repo: string, run: any, pending: any[] }[]>}
 */
export async function collect(get, owner) {
  const entries = [];
  for (const repo of await listRepos(get, owner)) {
    const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs`;
    const runs = [];
    for (let page = 1; ; page++) {
      const answer = await get(`${base}?status=waiting&per_page=100&page=${page}`);
      if (!answer || !Array.isArray(answer.workflow_runs)) throw new ApiError("a run list has no workflow_runs");
      runs.push(...answer.workflow_runs);
      if (answer.workflow_runs.length < 100) break;
    }
    for (const run of runs) {
      const pending = await get(`${base}/${encodeURIComponent(run.id)}/pending_deployments`);
      if (!Array.isArray(pending)) throw new ApiError("a pending deployment list is not a list");
      entries.push({ repo, run, pending });
    }
  }
  return entries;
}

/**
 * One row per run and environment, oldest first, with `superseded` (a newer waiting run of the same
 * repository, workflow and environment exists) and `old` (waiting at least OLD_DAYS).
 *
 * @param {{ repo: string, run: any, pending: any[] }[]} entries
 * @param {Date} now
 */
export function buildRows(entries, now) {
  const rows = [];
  for (const { repo, run, pending } of entries) {
    const environments = pending.length > 0 ? pending.map((p) => String(p?.environment?.name ?? "unknown")) : ["unknown"];
    for (const environment of new Set(environments)) {
      const created = new Date(run.created_at);
      rows.push({
        repo,
        runId: Number(run.id),
        runNumber: Number(run.run_number),
        workflowId: Number(run.workflow_id),
        workflow: String(run.name ?? "unnamed workflow"),
        branch: String(run.head_branch ?? ""),
        event: String(run.event ?? ""),
        environment,
        createdAt: created.toISOString(),
        ageMs: Math.max(0, now.getTime() - created.getTime()),
        url: String(run.html_url ?? ""),
      });
    }
  }
  rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.runId - b.runId || a.environment.localeCompare(b.environment));
  const newest = new Map();
  for (const row of rows) {
    const key = `${row.repo}\u0000${row.workflowId}\u0000${row.environment}`;
    const seen = newest.get(key);
    if (!seen || row.createdAt > seen.createdAt || (row.createdAt === seen.createdAt && row.runId > seen.runId)) newest.set(key, row);
  }
  return rows.map((row) => ({
    ...row,
    superseded: newest.get(`${row.repo}\u0000${row.workflowId}\u0000${row.environment}`) !== row,
    old: row.ageMs >= OLD_DAYS * DAY,
  }));
}

/** SHA-256 of the sorted run IDs: it changes when a run starts or stops waiting, and only then. */
export function fingerprint(rows) {
  const ids = [...new Set(rows.map((r) => r.runId))].sort((a, b) => a - b);
  return createHash("sha256").update(ids.join("\n")).digest("hex");
}

/** "45 min", "5 h", "3 d". */
export function formatAge(ms) {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} d`;
}

/**
 * Text from a run (a branch or workflow name can come from a fork) made safe for Slack mrkdwn: the three
 * control characters escaped, as Slack asks, and the formatting characters neutralized so a name cannot
 * bold, strike or code-format the line.
 */
export function slackEscape(text) {
  return String(text)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replace(/[*_~`|]/g, (c) => `${c}​`);
}

const RUN_URL = /^https:\/\/github\.com\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+\/actions\/runs\/\d+$/;

/**
 * The Slack message: a count line, then one line per run and environment.
 *
 * @param {ReturnType<typeof buildRows>} rows
 * @param {string} owner
 */
export function slackText(rows, owner) {
  if (rows.length === 0) return "No runs waiting on deployment review.";
  const runs = new Set(rows.map((r) => r.runId)).size;
  const repos = new Set(rows.map((r) => r.repo)).size;
  const superseded = rows.filter((r) => r.superseded).length;
  const head = [
    `*${runs} run${runs === 1 ? "" : "s"} waiting on deployment review* in ${repos} ${slackEscape(owner)} repositor${repos === 1 ? "y" : "ies"}`,
    superseded > 0 ? `, ${superseded} superseded by a newer run` : "",
  ].join("");
  const lines = rows.slice(0, MAX_LINES).map((r) => {
    const tags = [r.superseded ? "superseded" : "", r.old ? `old: GitHub fails it at ${LIMIT_DAYS} days` : ""].filter(Boolean);
    const link = RUN_URL.test(r.url) ? `<${r.url}|run ${r.runNumber}>` : `run ${r.runNumber}`;
    const branch = r.branch ? ` (${slackEscape(r.branch)})` : "";
    return `• ${slackEscape(r.repo)} / ${slackEscape(r.workflow)}${branch} → ${slackEscape(r.environment)}, ${formatAge(r.ageMs)}${tags.length ? `, ${tags.join(", ")}` : ""}, ${link}`;
  });
  if (rows.length > MAX_LINES) lines.push(`…and ${rows.length - MAX_LINES} more in the organization's Actions tabs.`);
  return [head, ...lines].join("\n");
}

/**
 * The job summary. Counts only: this repository is public, and the list goes to the private channel.
 *
 * @param {ReturnType<typeof buildRows>} rows
 */
export function summaryText(rows) {
  if (rows.length === 0) return "## Runs waiting on deployment review\n\nNo runs waiting.\n";
  const runs = new Set(rows.map((r) => r.runId)).size;
  const repos = new Set(rows.map((r) => r.repo)).size;
  return [
    "## Runs waiting on deployment review",
    "",
    "| Count | What |",
    "| ----- | ---- |",
    `| ${runs} | Runs waiting |`,
    `| ${repos} | Repositories with one |`,
    `| ${rows.length} | Run and environment pairs |`,
    `| ${rows.filter((r) => r.superseded).length} | Superseded by a newer run |`,
    `| ${rows.filter((r) => r.old).length} | Waiting ${OLD_DAYS} days or more (GitHub fails a run at ${LIMIT_DAYS}) |`,
    "",
    "Counts only, because this repository is public. The list goes to Slack.",
    "",
  ].join("\n");
}

const USAGE = [
  "usage: node bin/waiting-deployments.mjs [--owner OWNER] [--now ISO-TIME] [--summary FILE] [--slack FILE] [--key-file FILE] [--outputs FILE]",
  "       node bin/waiting-deployments.mjs --post FILE [--outputs FILE]",
].join("\n");

class UsageError extends Error {}

function parse(argv) {
  const opts = { owner: "monte3l", now: new Date() };
  const flags = { "--owner": "owner", "--now": "now", "--summary": "summary", "--slack": "slack", "--key-file": "keyFile", "--outputs": "outputs", "--post": "post" };
  for (let i = 0; i < argv.length; i++) {
    const name = flags[argv[i]];
    if (!name) throw new UsageError(`cannot use "${argv[i]}"`);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) throw new UsageError(`${argv[i]} needs a value`);
    opts[name] = name === "now" ? new Date(value) : value;
    i++;
  }
  if (Number.isNaN(opts.now.getTime())) throw new UsageError("--now needs an ISO time");
  if (!/^[A-Za-z0-9-]+$/.test(opts.owner)) throw new UsageError("--owner is not an organization name");
  if (opts.post && (opts.summary || opts.slack || opts.keyFile)) throw new UsageError("--post takes only --outputs");
  return opts;
}

/**
 * The CLI. Scan mode reads the API and writes the files; post mode sends a saved message to the webhook in
 * SLACK_WEBHOOK_URL. Stdout holds counts only. Exit codes: 0 done, 2 usage, 3 an API call or the post failed.
 *
 * @param {string[]} argv
 * @param {{ fetch?: typeof fetch, env?: Record<string, string | undefined>, log?: (s: string) => void, error?: (s: string) => void }} io
 * @returns {Promise<number>}
 */
export async function main(argv, { fetch: fetchImpl = fetch, env = process.env, log = console.log, error = console.error } = {}) {
  let opts;
  try {
    opts = parse(argv);
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    error(`waiting-deployments: ${e.message}\n${USAGE}`);
    return 2;
  }
  const output = (pairs) => {
    if (!opts.outputs) return;
    appendFileSync(opts.outputs, Object.entries(pairs).map(([k, v]) => `${k}=${v}\n`).join(""));
  };

  if (opts.post) {
    const url = env.SLACK_WEBHOOK_URL;
    if (!url) {
      log("SLACK_WEBHOOK_URL is not set: nothing posted");
      output({ posted: "false" });
      return 0;
    }
    if (!/^https:\/\/hooks\.slack\.com\//.test(url)) {
      error("waiting-deployments: SLACK_WEBHOOK_URL is not a Slack incoming webhook");
      return 2;
    }
    let res;
    try {
      res = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json" }, body: readFileSync(opts.post, "utf8") });
    } catch {
      error("waiting-deployments: the Slack post could not connect");
      return 3;
    }
    if (!res.ok) {
      error(`waiting-deployments: Slack answered HTTP ${res.status}`);
      return 3;
    }
    log("posted to Slack");
    output({ posted: "true" });
    return 0;
  }

  const token = env.GH_TOKEN || env.GITHUB_TOKEN;
  if (!token) {
    error("waiting-deployments: GH_TOKEN is not set");
    return 2;
  }
  let rows;
  try {
    rows = buildRows(await collect(client(token, fetchImpl), opts.owner), opts.now);
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    error(`waiting-deployments: ${e.message}`);
    return 3;
  }
  const key = fingerprint(rows);
  const runs = new Set(rows.map((r) => r.runId)).size;
  if (opts.summary) appendFileSync(opts.summary, summaryText(rows));
  if (opts.slack) writeFileSync(opts.slack, `${JSON.stringify({ text: slackText(rows, opts.owner) })}\n`);
  if (opts.keyFile) writeFileSync(opts.keyFile, `${key}\n`);
  output({ fingerprint: key, count: String(runs) });
  log(`${runs} run(s) waiting, ${rows.filter((r) => r.superseded).length} superseded`);
  return 0;
}
