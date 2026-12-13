// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// bin/waiting-deployments.mjs and its rules: the runs waiting on a deployment review across the organization,
// replayed from answers in the shape the REST API gives (list organization repositories, list workflow runs
// with status=waiting, get pending deployments), and the workflow that runs it. tracker: M3L-309
// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { buildRows, fingerprint, formatAge, main, slackEscape, slackText, summaryText } from "../bin/lib/waiting-deployments.mjs";

const root = path.join(import.meta.dirname, "..");
const NOW = "2026-12-13T12:00:00Z";
const WEBHOOK = "https://hooks.slack.com/services/T000/B000/fixture";

const repo = (name, extra = {}) => ({ id: name.length, name, full_name: `monte3l/${name}`, owner: { login: "monte3l" }, private: false, archived: false, disabled: false, ...extra });
/** The installation's repository list, in the shape GET /installation/repositories answers. */
const installed = (...repos) => ({ total_count: repos.length, repositories: repos });
const run = (id, { repo: r = "m3l-dev", workflow = "Release", workflowId = 11, branch = "main", event = "push", created = "2026-12-13T10:00:00Z", number = id } = {}) => ({
  id,
  name: workflow,
  workflow_id: workflowId,
  head_branch: branch,
  event,
  status: "waiting",
  run_number: number,
  created_at: created,
  html_url: `https://github.com/monte3l/${r}/actions/runs/${id}`,
});
const pending = (...names) =>
  names.map((name, i) => ({
    environment: { id: 100 + i, node_id: "x", name, url: "x", html_url: "x" },
    wait_timer: 0,
    wait_timer_started_at: null,
    current_user_can_approve: false,
    reviewers: [{ type: "User", reviewer: { login: "reviewer" } }],
  }));

/**
 * A fetch that answers from a table of paths, records every call, and answers 404 to anything else.
 *
 * @param {Record<string, any>} answers path (after api.github.com) to JSON body, or { status } for an error
 */
function fakeFetch(answers) {
  const calls = [];
  const impl = async (url, init = {}) => {
    calls.push({ url, init });
    if (url === WEBHOOK) return { ok: answers.slackStatus === undefined, status: answers.slackStatus ?? 200, json: async () => ({}) };
    const key = url.replace("https://api.github.com", "");
    if (!(key in answers)) return { ok: false, status: 404, json: async () => ({ message: "Not Found" }) };
    const body = answers[key];
    if (body && typeof body.status === "number" && !Array.isArray(body)) return { ok: false, status: body.status, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => body };
  };
  return { impl, calls };
}

const REPOS = "/installation/repositories?per_page=100&page=1";
const runsPath = (r) => `/repos/monte3l/${r}/actions/runs?status=waiting&per_page=100&page=1`;
const pendingPath = (r, id) => `/repos/monte3l/${r}/actions/runs/${id}/pending_deployments`;

/** Runs the CLI in scan mode against the answers; returns the exit code, the files and what it printed. */
async function scan(answers, extraArgs = []) {
  const dir = mkdtempSync(path.join(tmpdir(), "waiting-deployments-"));
  const files = { summary: path.join(dir, "summary.md"), slack: path.join(dir, "slack.json"), key: path.join(dir, "key"), outputs: path.join(dir, "outputs") };
  writeFileSync(files.summary, "");
  writeFileSync(files.outputs, "");
  const out = [];
  const err = [];
  const { impl, calls } = fakeFetch(answers);
  const code = await main(
    ["--owner", "monte3l", "--now", NOW, "--summary", files.summary, "--slack", files.slack, "--key-file", files.key, "--outputs", files.outputs, ...extraArgs],
    { fetch: impl, env: { GH_TOKEN: "test-token" }, log: (s) => out.push(s), error: (s) => err.push(s) },
  );
  const read = (f) => {
    try {
      return readFileSync(f, "utf8");
    } catch {
      return undefined;
    }
  };
  const slack = read(files.slack);
  return { code, out: out.join("\n"), err: err.join("\n"), calls, summary: read(files.summary), slack: slack && JSON.parse(slack).text, key: read(files.key), outputs: read(files.outputs) };
}

describe("waiting-deployments: the scan", () => {
  it("no runs: says so, posts the empty text, and counts zero", async () => {
    const r = await scan({ [REPOS]: installed(repo("m3l-dev"), repo("m3l-themes")), [runsPath("m3l-dev")]: { total_count: 0, workflow_runs: [] }, [runsPath("m3l-themes")]: { total_count: 0, workflow_runs: [] } });
    assert.equal(r.code, 0);
    assert.match(r.summary, /No runs waiting\./);
    assert.equal(r.slack, "No runs waiting on deployment review.");
    assert.match(r.outputs, /^count=0$/m);
    assert.match(r.outputs, /^fingerprint=[0-9a-f]{64}$/m);
    assert.equal(r.calls.length, 3, "one call for the repositories and one per repository");
  });

  it("archived, disabled, private and other owners' repositories are skipped", async () => {
    const r = await scan({
      [REPOS]: installed(repo("m3l-dev"), repo("old", { archived: true }), repo("off", { disabled: true }), repo("hidden", { private: true }), repo("theirs", { owner: { login: "someone" } })),
      [runsPath("m3l-dev")]: { total_count: 0, workflow_runs: [] },
    });
    assert.equal(r.code, 0);
    assert.equal(r.calls.length, 2, "only m3l-dev is read");
  });

  it("one run: one line with repository, workflow, branch, environment, age and link", async () => {
    const r = await scan({
      [REPOS]: installed(repo("m3l-dev")),
      [runsPath("m3l-dev")]: { total_count: 1, workflow_runs: [run(501)] },
      [pendingPath("m3l-dev", 501)]: pending("release"),
    });
    assert.equal(r.code, 0);
    const lines = r.slack.split("\n");
    assert.equal(lines[0], "*1 run waiting on deployment review* in 1 monte3l repository");
    assert.equal(lines[1], "• m3l-dev / Release (main) → release, 2 h, <https://github.com/monte3l/m3l-dev/actions/runs/501|run 501>");
    assert.match(r.outputs, /^count=1$/m);
  });

  it("a superseded pair: the older run is tagged, the newer is not, and an old one is marked", async () => {
    const r = await scan({
      [REPOS]: installed(repo("m3l-dev")),
      [runsPath("m3l-dev")]: { total_count: 2, workflow_runs: [run(502, { created: "2026-12-12T12:00:00Z" }), run(401, { created: "2026-12-01T12:00:00Z" })] },
      [pendingPath("m3l-dev", 502)]: pending("release"),
      [pendingPath("m3l-dev", 401)]: pending("release"),
    });
    const [head, older, newer] = r.slack.split("\n");
    assert.match(head, /2 runs waiting.*, 1 superseded by a newer run$/);
    assert.match(older, /run 401>$/);
    assert.match(older, /12 d, superseded, old: GitHub fails it at 30 days,/);
    assert.match(newer, /run 502>$/);
    assert.doesNotMatch(newer, /superseded|old:/);
    assert.match(r.summary, /\| 1 \| Superseded by a newer run \|/);
  });

  it("two environments on one run: one line each, one run counted, neither superseded", async () => {
    const r = await scan({
      [REPOS]: installed(repo("m3l-dev")),
      [runsPath("m3l-dev")]: { total_count: 1, workflow_runs: [run(601)] },
      [pendingPath("m3l-dev", 601)]: pending("npm", "marketplace"),
    });
    const lines = r.slack.split("\n");
    assert.equal(lines.length, 3);
    assert.match(lines[0], /^\*1 run waiting/);
    assert.match(lines[1], /→ marketplace,/);
    assert.match(lines[2], /→ npm,/);
    assert.doesNotMatch(r.slack, /superseded/);
    assert.match(r.outputs, /^count=1$/m);
  });

  it("an API error fails with exit 3 and a message that names no path or repository", async () => {
    const r = await scan({ [REPOS]: installed(repo("m3l-dev")), [runsPath("m3l-dev")]: { status: 403 } });
    assert.equal(r.code, 3);
    assert.match(r.err, /HTTP 403/);
    assert.doesNotMatch(r.err, /m3l-dev|\/repos\//);
    assert.equal(r.slack, undefined, "no message is written");
    assert.equal(r.outputs, "", "no fingerprint, so nothing is posted or remembered");
  });

  it("the log and the summary hold counts only, because the job log is public", async () => {
    const r = await scan({
      [REPOS]: installed(repo("m3l-dev")),
      [runsPath("m3l-dev")]: { total_count: 1, workflow_runs: [run(701, { branch: "feature/secret-name" })] },
      [pendingPath("m3l-dev", 701)]: pending("release"),
    });
    for (const text of [r.out, r.summary]) {
      assert.doesNotMatch(text, /m3l-dev|Release|feature|release|701/);
    }
  });

  it("follows the pages of a repository list", async () => {
    const many = Array.from({ length: 100 }, (_, i) => repo(`r${String(i).padStart(3, "0")}`));
    const answers = { [REPOS]: installed(...many), "/installation/repositories?per_page=100&page=2": installed(repo("last")) };
    for (const r of [...many, repo("last")]) answers[runsPath(r.name)] = { total_count: 0, workflow_runs: [] };
    const r = await scan(answers);
    assert.equal(r.code, 0);
    assert.ok(r.calls.some((c) => c.url.endsWith("/repos/monte3l/last/actions/runs?status=waiting&per_page=100&page=1")));
  });

  it("refuses a missing token and an unknown flag", async () => {
    assert.equal(await main(["--owner", "monte3l"], { fetch: fakeFetch({}).impl, env: {}, log() {}, error() {} }), 2);
    assert.equal(await main(["--bogus", "x"], { fetch: fakeFetch({}).impl, env: { GH_TOKEN: "t" }, log() {}, error() {} }), 2);
    assert.equal(await main(["--owner", "a/b"], { fetch: fakeFetch({}).impl, env: { GH_TOKEN: "t" }, log() {}, error() {} }), 2);
  });
});

describe("waiting-deployments: the rules", () => {
  const now = new Date(NOW);

  it("the fingerprint depends on the set of run ids only", () => {
    const a = buildRows([{ repo: "x", run: run(1), pending: pending("e") }, { repo: "y", run: run(2), pending: pending("e", "f") }], now);
    const b = buildRows([{ repo: "y", run: run(2), pending: pending("f") }, { repo: "x", run: run(1, { created: "2026-12-01T00:00:00Z" }), pending: pending("e") }], now);
    assert.equal(fingerprint(a), fingerprint(b));
    assert.notEqual(fingerprint(a), fingerprint(a.filter((r) => r.runId === 1)));
  });

  it("superseded is per repository, workflow and environment", () => {
    const rows = buildRows(
      [
        { repo: "x", run: run(1, { created: "2026-12-10T00:00:00Z" }), pending: pending("e") },
        { repo: "x", run: run(2, { created: "2026-12-11T00:00:00Z", workflowId: 99 }), pending: pending("e") },
        { repo: "y", run: run(3, { created: "2026-12-12T00:00:00Z" }), pending: pending("e") },
        { repo: "x", run: run(4, { created: "2026-12-12T00:00:00Z" }), pending: pending("other") },
      ],
      now,
    );
    assert.deepEqual(rows.filter((r) => r.superseded), []);
  });

  it("a fork's branch or workflow name cannot inject Slack markup or a link", () => {
    const rows = buildRows([{ repo: "x", run: run(9, { branch: "<!channel> *bold* <https://evil.test|click>", workflow: "a & b `c`" }), pending: pending("e") }], now);
    const text = slackText(rows, "monte3l");
    assert.doesNotMatch(text, /<!channel>|<https:\/\/evil/);
    assert.match(text, /&lt;!channel&gt;/);
    assert.match(text, /a &amp; b/);
    assert.equal(slackEscape("*x*"), "*​x*​");
  });

  it("a run link that is not a GitHub run URL is not linked", () => {
    const bad = { ...run(10), html_url: "https://evil.test/x" };
    const text = slackText(buildRows([{ repo: "x", run: bad, pending: pending("e") }], now), "monte3l");
    assert.doesNotMatch(text, /evil/);
    assert.match(text, /, run 10$/);
  });

  it("a run with no pending deployment still shows, under an unknown environment", () => {
    const rows = buildRows([{ repo: "x", run: run(11), pending: [] }], now);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].environment, "unknown");
  });

  it("a long list is cut with a count", () => {
    const entries = Array.from({ length: 45 }, (_, i) => ({ repo: "x", run: run(i + 1, { workflowId: i }), pending: pending("e") }));
    const text = slackText(buildRows(entries, now), "monte3l");
    assert.equal(text.split("\n").length, 1 + 40 + 1);
    assert.match(text, /…and 5 more/);
  });

  it("ages read in minutes, hours, then days", () => {
    assert.equal(formatAge(5 * 60000), "5 min");
    assert.equal(formatAge(5 * 3600000), "5 h");
    assert.equal(formatAge(3 * 86400000), "3 d");
  });

  it("the empty summary says so", () => {
    assert.match(summaryText([]), /No runs waiting\./);
  });
});

describe("waiting-deployments: the post", () => {
  const post = async (env, answers = {}) => {
    const dir = mkdtempSync(path.join(tmpdir(), "waiting-deployments-post-"));
    const file = path.join(dir, "slack.json");
    const outputs = path.join(dir, "outputs");
    writeFileSync(file, '{"text":"hello"}\n');
    writeFileSync(outputs, "");
    const { impl, calls } = fakeFetch(answers);
    const lines = [];
    const code = await main(["--post", file, "--outputs", outputs], { fetch: impl, env, log: (s) => lines.push(s), error: (s) => lines.push(s) });
    return { code, calls, outputs: readFileSync(outputs, "utf8"), lines };
  };

  it("posts the saved message to the webhook", async () => {
    const r = await post({ SLACK_WEBHOOK_URL: WEBHOOK });
    assert.equal(r.code, 0);
    assert.equal(r.calls.length, 1);
    assert.equal(r.calls[0].init.method, "POST");
    assert.equal(r.calls[0].init.body, '{"text":"hello"}\n');
    assert.match(r.outputs, /^posted=true$/m);
  });

  it("with no webhook posts nothing and says so, so the list is not remembered", async () => {
    const r = await post({});
    assert.equal(r.code, 0);
    assert.equal(r.calls.length, 0);
    assert.match(r.outputs, /^posted=false$/m);
  });

  it("a failed post is exit 3, and a URL that is not a Slack webhook is refused", async () => {
    assert.equal((await post({ SLACK_WEBHOOK_URL: WEBHOOK }, { slackStatus: 500 })).code, 3);
    const r = await post({ SLACK_WEBHOOK_URL: "https://evil.test/hook" });
    assert.equal(r.code, 2);
    assert.equal(r.calls.length, 0);
  });
});

describe("waiting-deployments.yml", () => {
  const text = readFileSync(path.join(root, ".github", "workflows", "waiting-deployments.yml"), "utf8");

  it("runs hourly, daily and by hand, with no permission at the top", () => {
    assert.match(text, /- cron: "23 \* \* \* \*"/);
    assert.match(text, /- cron: "7 7 \* \* \*"/);
    assert.match(text, /^\s+workflow_dispatch:/m);
    assert.match(text, /^permissions: \{\}$/m);
    assert.match(text, /^\s+timeout-minutes: 5$/m);
    assert.match(text, /cancel-in-progress: true/);
  });

  it("the daily condition names the daily cron exactly", () => {
    assert.match(text, /github\.event\.schedule == '7 7 \* \* \*'/);
  });

  it("asks the App for Actions read and nothing else", () => {
    const perms = [...text.matchAll(/^\s+permission-([a-z-]+): (\w+)$/gm)].map((m) => `${m[1]}:${m[2]}`);
    assert.deepEqual(perms, ["actions:read"]);
  });

  it("pins every action by commit SHA and never interpolates run data into a script", () => {
    for (const m of text.matchAll(/uses: (\S+)/g)) assert.match(m[1], /@[0-9a-f]{40}$/, m[1]);
    for (const m of text.matchAll(/^\s+run: (.*)$/gm)) assert.doesNotMatch(m[1], /\$\{\{/, "a run line holds no expression");
    const blocks = text.split(/^\s+- name: /m).filter((b) => /\brun: \|/.test(b));
    for (const block of blocks) assert.doesNotMatch(block.split("run: |")[1], /\$\{\{/, "a run block holds no expression");
    assert.doesNotMatch(text, /head_branch|workflow_run|github\.event\.(?!schedule)/);
  });

  it("checks out without keeping the credentials", () => {
    assert.match(text, /persist-credentials: false/);
  });
});
