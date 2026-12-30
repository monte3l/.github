// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// The "Scan for secrets" step of workflow-templates/secret-scan.yml, run with a stub scanner: which commits each
// event scans, and what the step says for a clean scan, a finding and a scan that failed. The real scanner runs in
// CI. Also the digest half of the pin parity, and the baseline item, which must stay quiet until a repository
// runs the workflow.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pinProblems } from "../bin/pin-parity.mjs";

const root = path.join(import.meta.dirname, "..");
const read = (rel) => readFileSync(path.join(root, rel), "utf8");
const template = read("workflow-templates/secret-scan.yml");

/** The `run: |` script of the step with this name, dedented. */
function script(stepName) {
  const lines = template.split("\n");
  const start = lines.findIndex((l) => l.trim() === `- name: ${stepName}`);
  assert.ok(start >= 0, `no step named ${stepName}`);
  const run = lines.findIndex((l, i) => i > start && l.trim() === "run: |");
  const indent = lines[run + 1].match(/^ */)[0].length;
  const body = [];
  for (const line of lines.slice(run + 1)) {
    if (line.trim() !== "" && !line.startsWith(" ".repeat(indent))) break;
    body.push(line.slice(indent));
  }
  return body.join("\n");
}

const KNOWN = "a".repeat(40);
const AFTER = "b".repeat(40);

/** Runs the scan step. The stub scanner records its arguments, writes `report` and exits `code`. */
function scan(env, { code = 0, report = { findings: [] } } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "secret-scan-"));
  mkdirSync(path.join(dir, "betterleaks"));
  mkdirSync(path.join(dir, "bin"));
  writeFileSync(path.join(dir, "report.json"), JSON.stringify(report));
  writeFileSync(
    path.join(dir, "betterleaks", "betterleaks"),
    `#!/usr/bin/env bash
printf '%s\\n' "$@" >"$RUNNER_TEMP/args"
while [[ $# -gt 0 ]]; do [[ "$1" == --output ]] && cp "$RUNNER_TEMP/report.json" "$2"; shift; done
exit ${code}
`,
    { mode: 0o755 },
  );
  // Only the commit KNOWN exists in this checkout.
  writeFileSync(path.join(dir, "bin", "git"), `#!/usr/bin/env bash\n[[ "$*" == "cat-file -e ${KNOWN}^{commit}" ]]\n`, { mode: 0o755 });
  const summary = path.join(dir, "summary.md");
  const r = spawnSync("bash", ["-eo", "pipefail", "-c", script("Scan for secrets")], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${path.join(dir, "bin")}:${process.env.PATH}`, PR_BASE: "", PR_HEAD: "", PUSH_BEFORE: "", PUSH_AFTER: "", ...env, RUNNER_TEMP: dir, GITHUB_STEP_SUMMARY: summary },
  });
  const args = path.join(dir, "args");
  return {
    status: r.status,
    out: r.stdout,
    err: r.stderr,
    args: existsSync(args) ? readFileSync(args, "utf8").trim().split("\n") : null,
    summary: existsSync(summary) ? readFileSync(summary, "utf8") : "",
  };
}

test("each event scans its own commits", () => {
  const pr = scan({ EVENT: "pull_request", PR_BASE: KNOWN, PR_HEAD: AFTER });
  assert.equal(pr.status, 0, pr.err);
  assert.ok(pr.args.includes(`--revision=${KNOWN}..${AFTER}`));
  assert.ok(pr.args.includes("--redact"));
  assert.equal(pr.args[pr.args.indexOf("--config") + 1], ".betterleaks.toml");
  assert.ok(scan({ EVENT: "push", PUSH_BEFORE: KNOWN, PUSH_AFTER: AFTER }).args.includes(`--revision=${KNOWN}..${AFTER}`));
  for (const EVENT of ["schedule", "workflow_dispatch"]) {
    const { args } = scan({ EVENT });
    assert.ok(args.includes("--include=merges,commit-messages"), EVENT);
    assert.ok(!args.some((a) => a.startsWith("--revision")), `${EVENT} scans the full history`);
  }
});

test("a push with no known commit before it scans the whole branch", () => {
  for (const PUSH_BEFORE of ["0".repeat(40), "c".repeat(40)]) {
    assert.ok(scan({ EVENT: "push", PUSH_BEFORE, PUSH_AFTER: AFTER }).args.includes(`--revision=${AFTER}`), PUSH_BEFORE);
  }
});

test("an event without its commits fails before it scans", () => {
  for (const env of [{ EVENT: "pull_request", PR_HEAD: AFTER }, { EVENT: "pull_request", PR_BASE: KNOWN }, { EVENT: "push", PUSH_BEFORE: KNOWN }]) {
    const r = scan(env);
    assert.equal(r.status, 1);
    assert.equal(r.args, null, "the scanner did not run");
    assert.match(r.out, /failing closed/);
  }
});

test("a finding fails the job and is listed without the matched text", () => {
  const finding = (rule_id, file, line, extra = {}) => ({
    rule_id,
    match: { full: "MATCHED-TEXT", value: "MATCHED-TEXT" },
    attributes: { "git.sha": AFTER, "git.author_email": "person@example.com" },
    location: { path: file, start_line: line },
    ...extra,
  });
  const { status, out, summary } = scan(
    { EVENT: "pull_request", PR_BASE: KNOWN, PR_HEAD: AFTER },
    { code: 2, report: { findings: [finding("generic", "src/a.ts", 7), finding("generic", "odd|`\n::warning::x", 1), finding("generic", "", 3)] } },
  );
  assert.equal(status, 1);
  assert.match(out, /^::error::generic in src\/a\.ts, line 7, commit bbbbbbbbbbbb$/m);
  assert.match(summary, /\| `generic` \| `src\/a\.ts` \| 7 \| `bbbbbbbbbbbb` \|/);
  assert.match(summary, /`\(commit message\)` \| 3 \|/);
  assert.doesNotMatch(out, /^::warning::/m, "a file name cannot start a workflow command");
  assert.match(summary, /`odd__/);
  for (const text of [out, summary]) assert.doesNotMatch(text, /MATCHED-TEXT|person@/);
});

test("a scan that failed is an error, never a clean result or a finding", () => {
  const { status, out, summary } = scan({ EVENT: "schedule" }, { code: 1 });
  assert.equal(status, 1);
  assert.match(out, /could not finish the scan/);
  assert.equal(summary, "");
});

test("the check has a neutral name, reports in the merge queue and can only read", () => {
  assert.match(template, /^name: Secret scan$/m);
  assert.match(template, /^ {4}name: Secret scan$/m);
  assert.match(template, /^ {2}merge_group:$/m);
  assert.deepEqual([...template.matchAll(/^\s+([a-z-]+): (?:read|write)$/gm)].map((m) => m[0].trim()), ["contents: read"]);
  assert.doesNotMatch(template, /upload-artifact|secrets\./);
});

test("this repository's copy is the template, apart from the branch and one comment", () => {
  const own = read(".github/workflows/secret-scan.yml");
  const behaviour = (text) => text.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
  assert.equal(behaviour(own), behaviour(template.replaceAll("$default-branch", "main")));
});

test("pin parity checks the digest as well as the version", () => {
  const pin = JSON.parse(read("blueprint/pins.json")).find((p) => p.name === "betterleaks");
  const old = "0".repeat(64);
  assert.deepEqual(pinProblems(pin, "f.yml", template), []);
  assert.deepEqual(pinProblems(pin, "f.yml", template.replace(pin.sha256, old)), [`f.yml: betterleaks sha256 pins ${old}, blueprint/pins.json says ${pin.sha256}`]);
  assert.equal(pinProblems(pin, "f.yml", template.replace(/BETTERLEAKS_SHA256: .*/, "")).length, 1);
  assert.equal(pinProblems({ ...pin, sha256: undefined }, "f.yml", template).length, 1, "a pattern without a digest");
  assert.equal(pinProblems({ ...pin, sha256Pattern: undefined }, "f.yml", template).length, 1, "a digest without a pattern");
});

/** Runs the real baseline item for a repository with these workflows and files. */
function item(workflows, files) {
  const lines = read("bin/apply-repo-baseline.sh").split("\n");
  const definition = (name) => {
    const start = lines.findIndex((l) => l.startsWith(`${name}() {`));
    assert.ok(start >= 0, `${name}() is not in the script`);
    return lines.slice(start, lines.findIndex((l, i) => i > start && l === "}") + 1).join("\n");
  };
  const program = `set -eEuo pipefail
trap 'exit 3' ERR
repo=monte3l/x mode=check ok=0 drift=0 skipped=0
file_content() { [[ " $FILES " == *" $1 "* ]] && echo text; }
${definition("skip")}
${definition("report_file")}
${definition("check_secret_scan_config")}
check_secret_scan_config
echo "ok=$ok drift=$drift skipped=$skipped"`;
  const r = spawnSync("bash", ["-c", program], { encoding: "utf8", env: { ...process.env, workflows_text: workflows, FILES: files } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}

test("the baseline item is drift only where the workflow runs without its config", () => {
  assert.match(item("name: Gitleaks\n", ""), /^SKIP {3}Secret scan config .*\nok=0 drift=0 skipped=1$/m);
  assert.match(item(template, ""), /^DRIFT {2}Secret scan config: none of \.betterleaks\.toml\nok=0 drift=1/m);
  assert.match(item(template, ".betterleaks.toml"), /^OK {5}Secret scan config: \.betterleaks\.toml\nok=1 drift=0/m);
});
