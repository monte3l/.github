// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// failure-notice.yml: the post step run for real under bash against a stub `curl`, and the rules that keep the
// template safe to copy: event data never inside the script text, no third-party action, nothing per repository.
// This repository's copy must differ from the template only in the default branch.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

const root = path.join(import.meta.dirname, "..");
const template = readFileSync(path.join(root, "workflow-templates", "failure-notice.yml"), "utf8");
const copy = readFileSync(path.join(root, ".github", "workflows", "failure-notice.yml"), "utf8");

/** The script of the "Post to Slack" step, with its YAML indentation removed. */
function postScript(text) {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line.includes("- name: Post to Slack"));
  assert.notEqual(start, -1, "the post step exists");
  const run = lines.findIndex((line, i) => i > start && /^\s+run: \|$/.test(line));
  assert.notEqual(run, -1, "the step has a run block");
  const body = [];
  for (const line of lines.slice(run + 1)) {
    if (line.trim() !== "" && !line.startsWith("          ")) break;
    body.push(line.slice(10));
  }
  return body.join("\n");
}

/** Runs the script with the given environment; the stub curl records its arguments and its standard input. */
function run(env) {
  const dir = mkdtempSync(path.join(tmpdir(), "failure-notice-"));
  const log = path.join(dir, "curl.log");
  writeFileSync(log, "");
  writeFileSync(
    path.join(dir, "curl"),
    `#!/usr/bin/env bash\nprintf 'ARGS %s\\n' "$*" >>"${log}"\ncat >>"${log}"\n`,
  );
  chmodSync(path.join(dir, "curl"), 0o755);
  const result = spawnSync("bash", ["-c", postScript(template)], {
    encoding: "utf8",
    env: { PATH: `${dir}:${process.env.PATH}`, ...env },
  });
  return { ...result, curl: readFileSync(log, "utf8") };
}

const EVENT = {
  REPO: "monte3l/example",
  WORKFLOW: "Nightly build",
  CONCLUSION: "failure",
  EVENT: "schedule",
  RUN_URL: "https://github.com/monte3l/example/actions/runs/1",
};

describe("failure-notice.yml", () => {
  it("posts nothing, and succeeds, when the webhook secret is not set", () => {
    const r = run({ ...EVENT, WEBHOOK: "" });
    assert.equal(r.status, 0);
    assert.equal(r.curl, "", "curl was not called");
  });

  it("posts one JSON line with the repository, workflow, event and run URL", () => {
    const r = run({ ...EVENT, WEBHOOK: "https://hooks.example.test/T/B/x" });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.curl, /ARGS .*https:\/\/hooks\.example\.test\/T\/B\/x/);
    const body = JSON.parse(r.curl.slice(r.curl.indexOf("\n") + 1));
    assert.equal(
      body.text,
      "failure: monte3l/example / Nightly build (schedule) https://github.com/monte3l/example/actions/runs/1",
    );
  });

  it("treats a workflow name as data, never as shell", () => {
    const marker = path.join(mkdtempSync(path.join(tmpdir(), "failure-notice-")), "ran");
    const r = run({
      ...EVENT,
      WORKFLOW: `x"; touch ${marker}; "$(touch ${marker})`,
      WEBHOOK: "https://hooks.example.test/T/B/x",
    });
    assert.equal(r.status, 0, r.stderr);
    assert.throws(() => readFileSync(marker), "the name was not executed");
    assert.equal(JSON.parse(r.curl.slice(r.curl.indexOf("\n") + 1)).text.includes(marker), true);
  });

  it("keeps event data out of the script text and uses no third-party action", () => {
    assert.doesNotMatch(postScript(template), /\$\{\{/, "an expression inside a run block is an injection point");
    assert.doesNotMatch(template, /^\s*-?\s*uses:/m, "the post is one curl, so there is no action to pin");
  });

  it("runs only for a failure or a timeout, never for itself, on the default branch", () => {
    assert.match(template, /workflow_run\.name != github\.workflow/);
    assert.match(
      template,
      /workflow_run\.head_repository\.full_name == github\.repository/,
      "a fork's own main branch passes the branches filter, so the run must come from this repository",
    );
    assert.match(template, /conclusion == 'failure'/);
    assert.match(template, /conclusion == 'timed_out'/);
    assert.match(template, /branches: \[\$default-branch\]/);
    assert.match(template, /^permissions: \{\}$/m);
    assert.match(template, /environment: slack-alerts/);
    assert.match(template, /timeout-minutes: 5/);
  });

  it("ignores zizmor's dangerous-triggers finding on the trigger line, and only that one", () => {
    const line = template.split("\n").find((l) => /^\s+workflow_run:/.test(l));
    assert.match(line, /# zizmor: ignore\[dangerous-triggers\]$/);
    assert.equal(template.match(/zizmor: ignore\[/g).length, 1, "one ignore, for one rule, on one line");
    assert.doesNotMatch(template, /actions\/checkout|ref:\s*\$\{\{/, "the reason for the ignore is that nothing is checked out");
  });

  it("holds nothing that belongs to one repository", () => {
    assert.doesNotMatch(template, /monte3l\/|hooks\.slack\.com|https:\/\/hooks/);
  });

  it("is this repository's copy with only the default branch filled in", () => {
    assert.equal(copy, template.replace("$default-branch", "main"));
  });
});
