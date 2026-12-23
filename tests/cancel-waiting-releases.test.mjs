// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// cancel-waiting-releases.yml may cancel a release run only while it waits at Prepare: a run past it has a
// tag and a draft, and cancelling that one strands them. These tests run the workflow's own shell against a
// stub `gh` that records every cancel, and hold the job name it looks for and the permissions around it.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

const root = path.join(import.meta.dirname, "..");
const read = (rel) => readFileSync(path.join(root, rel), "utf8");
const shared = read(".github/workflows/cancel-waiting-releases.yml");
const template = read("workflow-templates/release-queue.yml");
const code = (text) => text.split("\n").filter((line) => !line.trim().startsWith("#")).join("\n");

const REPO = "monte3l/m3l-x";
const RUNS = `repos/${REPO}/actions/runs`;
const list = (status) => `repos/${REPO}/actions/workflows/release.yml/runs?status=${status}&per_page=100`;
const OWN_SHA = "b".repeat(40);
const PREPARE = /^ +PREPARE_JOB: (.+)$/m.exec(shared)[1];

/** The shell of the one `run: |` block, which ends the file. */
function script() {
  const lines = shared.split("\n");
  const at = lines.findIndex((line) => line === "        run: |");
  assert.ok(at >= 0, "no run block");
  return lines
    .slice(at + 1)
    .map((line) => line.slice(10))
    .join("\n");
}

const run = (id, changes = {}) => ({
  id,
  status: "waiting",
  run_attempt: 1,
  head_branch: "main",
  head_sha: "a".repeat(40),
  created_at: "2026-12-17T17:12:35Z",
  ...changes,
});
const job = (name, status) => ({ name, status });
const atPrepare = [job(`Prepare / ${PREPARE}`, "waiting")];

/**
 * Runs the step. `runs` is a list of { run, jobs, listed, then, cancelFails }: `listed` is the statuses the
 * run is listed under, its own by default, and `then` is what the second read of the run and its jobs answers,
 * as after an approval in between. Returns the ids cancelled. `broken` is a path whose read fails.
 */
function cancel(runs, { broken } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "cancel-waiting-"));
  try {
    const world = { [`${RUNS}/999`]: [{ created_at: "2026-12-17T17:15:21Z" }] };
    for (const status of ["queued", "waiting"]) {
      const listed = runs.filter((r) => (r.listed ?? [r.run.status]).includes(status));
      world[list(status)] = [{ workflow_runs: listed.map((r) => ({ id: r.run.id })) }];
    }
    const jobsOf = (jobs) => ({ total_count: jobs.length, jobs });
    const fails = [];
    for (const r of runs) {
      const jobs = r.jobs ?? atPrepare;
      world[`${RUNS}/${r.run.id}`] = [r.run, r.then?.run ?? r.run];
      world[`${RUNS}/${r.run.id}/jobs?per_page=100`] = [jobsOf(jobs), jobsOf(r.then?.jobs ?? jobs)];
      if (r.cancelFails) fails.push(`${RUNS}/${r.run.id}/cancel`);
    }
    if (broken) delete world[broken];
    writeFileSync(path.join(dir, "world.json"), JSON.stringify({ world, fails }));
    writeFileSync(
      path.join(dir, "gh"),
      `#!${process.execPath}
const fs = require("node:fs");
const { spawnSync } = require("node:child_process");
const dir = ${JSON.stringify(dir)};
const { world, fails } = JSON.parse(fs.readFileSync(dir + "/world.json", "utf8"));
const args = process.argv.slice(2);
const url = args.find((a) => a.startsWith("repos/"));
if (args.includes("POST")) {
  if (fails.includes(url)) { console.error("HTTP 409"); process.exit(1); }
  fs.appendFileSync(dir + "/cancelled", url + "\\n");
  process.exit(0);
}
if (!world[url]) { console.error("HTTP 404: " + url); process.exit(1); }
const seen = dir + "/seen-" + url.replace(/\\W/g, "_");
const nth = fs.existsSync(seen) ? 1 : 0;
fs.writeFileSync(seen, "");
const answer = JSON.stringify(world[url][Math.min(nth, world[url].length - 1)]);
const jq = args.indexOf("--jq");
if (jq < 0) { console.log(answer); process.exit(0); }
const out = spawnSync("jq", ["-r", args[jq + 1]], { input: answer, encoding: "utf8" });
process.stdout.write(out.stdout);
process.exit(out.status);
`,
    );
    chmodSync(path.join(dir, "gh"), 0o755);
    // `bash -e` is how Actions runs a step with no `shell:`.
    const result = spawnSync("bash", ["-e", "-c", script()], {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH}`,
        GITHUB_REPOSITORY: REPO,
        GITHUB_RUN_ID: "999",
        GITHUB_SHA: OWN_SHA,
        DEFAULT_BRANCH: "main",
        PREPARE_JOB: PREPARE,
      },
    });
    const log = path.join(dir, "cancelled");
    const ids = existsSync(log) ? [...readFileSync(log, "utf8").matchAll(/runs\/(\d+)\/cancel/g)].map((m) => Number(m[1])) : [];
    return { status: result.status, text: result.stdout + result.stderr, ids };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The run is left alone and the job still passes. */
function kept(entry) {
  const result = cancel([entry]);
  assert.equal(result.status, 0, result.text);
  assert.deepEqual(result.ids, [], result.text);
}

test("an older run waiting at Prepare is cancelled", () => {
  const result = cancel([{ run: run(1) }]);
  assert.equal(result.status, 0, result.text);
  assert.deepEqual(result.ids, [1]);
});

// GitHub can report a run as `queued` while its one job waits for the approval (m3l-dev run 51343855161).
test("an older run GitHub calls queued is cancelled when its Prepare job waits", () => {
  const result = cancel([{ run: run(1, { status: "queued" }) }]);
  assert.equal(result.status, 0, result.text);
  assert.deepEqual(result.ids, [1]);
});

test("a queued run whose Prepare does not wait is kept: it is about to start, or past it", () => {
  const queued = run(1, { status: "queued" });
  kept({ run: queued, jobs: [] });
  for (const status of ["queued", "pending", "in_progress", "completed"]) kept({ run: queued, jobs: [job(`Prepare / ${PREPARE}`, status)] });
  const done = job(`Prepare / ${PREPARE}`, "completed");
  for (const status of ["queued", "waiting"]) kept({ run: queued, jobs: [done, job("Finalize / Publish", status)] });
  kept({ run: queued, jobs: [job("Finalize / Publish", "waiting")] });
});

test("a run listed under both statuses is handled once", () => {
  const result = cancel([{ run: run(1), listed: ["queued", "waiting"] }]);
  assert.equal(result.status, 0, result.text);
  assert.deepEqual(result.ids, [1]);
});

test("nothing waits: nothing is cancelled and the job passes", () => {
  const result = cancel([]);
  assert.equal(result.status, 0, result.text);
  assert.deepEqual(result.ids, []);
});

test("a run waiting at the publish is kept: its tag and draft exist", () => {
  kept({ run: run(1), jobs: [job(`Prepare / ${PREPARE}`, "completed"), job("Assets", "completed"), job("Finalize / Publish", "waiting")] });
});

test("a run whose only job is another one that waits is kept", () => {
  kept({ run: run(1), jobs: [job("Finalize / Publish", "waiting")] });
  kept({ run: run(1), jobs: [job(PREPARE, "waiting")] });
});

test("a run with any second job is kept, even while Prepare waits", () => {
  kept({ run: run(1), jobs: [...atPrepare, job("Build", "in_progress")] });
});

test("a run with no job listed yet is kept", () => {
  kept({ run: run(1), jobs: [] });
});

test("a run whose Prepare has started is kept, whatever the run's own status says", () => {
  for (const status of ["queued", "in_progress", "completed"]) kept({ run: run(1), jobs: [job(`Prepare / ${PREPARE}`, status)] });
});

test("a run that stopped waiting after it was listed is kept", () => {
  for (const status of ["in_progress", "completed", "pending"]) kept({ run: run(1, { status }), listed: ["queued", "waiting"] });
});

test("the run of the same commit, a newer run and one of the same second are kept", () => {
  for (const status of ["waiting", "queued"]) {
    kept({ run: run(1, { status, head_sha: OWN_SHA }) });
    kept({ run: run(1, { status, created_at: "2026-12-17T17:15:22Z" }) });
    kept({ run: run(1, { status, created_at: "2026-12-17T17:15:21Z" }) });
  }
});

test("a re-run is kept: an earlier attempt may have made a draft", () => {
  kept({ run: run(1, { run_attempt: 2 }) });
});

test("a run on another branch is kept", () => {
  kept({ run: run(1, { head_branch: "next" }) });
});

test("each run is judged on its own", () => {
  const result = cancel([{ run: run(1) }, { run: run(2), jobs: [job("Finalize / Publish", "waiting")] }, { run: run(3) }]);
  assert.equal(result.status, 0, result.text);
  assert.deepEqual(result.ids, [1, 3]);
});

test("a refused cancel of a run that stopped waiting is fine, one that still waits fails the job", () => {
  const then = { run: run(1, { status: "in_progress" }), jobs: [job(`Prepare / ${PREPARE}`, "in_progress")] };
  const approved = cancel([{ run: run(1), cancelFails: true, then }]);
  assert.equal(approved.status, 0, approved.text);
  const stuck = cancel([{ run: run(1), cancelFails: true }, { run: run(2) }]);
  assert.equal(stuck.status, 1, stuck.text);
  assert.match(stuck.text, /::error title=Release run not cancelled::run 1 /);
  assert.deepEqual(stuck.ids, [2], "the other runs are still handled");
});

test("a failed read stops the job and cancels nothing", () => {
  for (const broken of [list("queued"), list("waiting"), `${RUNS}/999`, `${RUNS}/1`, `${RUNS}/1/jobs?per_page=100`]) {
    const result = cancel([{ run: run(1) }], { broken });
    assert.notEqual(result.status, 0, `${broken}: ${result.text}`);
    assert.deepEqual(result.ids, [], broken);
  }
});

test("the job name it looks for is the one release-prepare.yml has, its only job", () => {
  const names = [...read(".github/workflows/release-prepare.yml").matchAll(/^ {4}name: (.+)$/gm)].map((m) => m[1]);
  assert.deepEqual(names, [PREPARE]);
});

test("it holds actions: write and nothing else, with no secret, environment or action", () => {
  for (const text of [shared, template]) {
    assert.match(text, /^permissions: \{\}$/m);
    assert.deepEqual(code(text).match(/^ {6}[a-z-]+: (?:write|read)\b/gm), ["      actions: write"]);
    assert.doesNotMatch(code(text), /secrets|environment:|uses: actions\/|cancel-in-progress: true/);
  }
});

test("neither file shares the concurrency group of release.yml, which is the queue it clears", () => {
  const group = (text) => /^ +group: (.+)$/m.exec(code(text))[1];
  const groups = [group(shared), group(template), group(read("workflow-templates/release.yml"))];
  assert.equal(new Set(groups).size, 3, groups.join(" | "));
});

test("the template calls the shared workflow at a full SHA, on a push to the default branch only", () => {
  assert.match(template, /uses: monte3l\/\.github\/\.github\/workflows\/cancel-waiting-releases\.yml@[0-9a-f]{40} # /);
  assert.match(code(template), /^on:\n {2}push:\n {4}branches: \[\$default-branch\]\n\npermissions/m);
});
