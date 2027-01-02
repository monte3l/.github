// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// What apply-repo-baseline.sh --apply checks before it writes the `main` ruleset, so it never writes one that
// blocks every merge (tracker: M3L-443, M3L-445, M3L-448). Runs the whole script against a fake gh that logs
// each write. The fake fails the label list, the first call after the rulesets, to end the run there.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

const root = path.join(import.meta.dirname, "..");
const script = path.join(root, "bin", "apply-repo-baseline.sh");

const GH = `#!/usr/bin/env bash
[[ "$1" == label ]] && { echo "stop after the rulesets (HTTP 500)" >&2; exit 1; }
method=GET filter=. target=""
shift
while (($#)); do
  case "$1" in
    -X) method="$2"; shift ;;
    --jq) filter="$2"; shift ;;
    --input) shift ;;
    *) target="$1" ;;
  esac
  shift
done
if [[ "$method" != GET ]]; then
  printf '%s %s %s\\n' "$method" "$target" "$(cat)" >>"$LOG"
  exit 0
fi
answer="$(jq -c --arg t "$target" '.[$t] // {status: 404}' "$ANSWERS")"
status="$(jq -r .status <<<"$answer")"
if [[ "$status" != 200 ]]; then
  echo "gh: failed (HTTP $status)" >&2
  exit 1
fi
jq -r ".body | $filter" <<<"$answer"
`;

const ok = (body) => ({ status: 200, body });
const file = (text) => ok({ content: Buffer.from(text).toString("base64") });
const VERIFY = "on:\n  pull_request:\n  merge_group:\njobs:\n  verify:\n    runs-on: ubuntu-latest\n";

/** Runs --apply. `answers` maps an API path under the repository to a reply, over the defaults here. */
function apply({ isPrivate = false, answers = {} } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "ruleset-safety-"));
  try {
    const replies = {
      "": ok({ private: isPrivate }),
      "/actions/permissions/workflow": ok({}),
      "/actions/permissions/fork-pr-contributor-approval": ok({}),
      "/actions/permissions": ok({ enabled: true, allowed_actions: "all" }),
      "/contents/.github/workflows": ok([{ type: "file", name: "verify.yml" }]),
      "/contents/.github/workflows/verify.yml": file(VERIFY),
      "/rulesets": ok([]),
      "/code-scanning/default-setup": ok({ state: "configured" }),
      ...answers,
    };
    const full = Object.fromEntries(Object.entries(replies).map(([p, reply]) => [`repos/monte3l/m3l-x${p}`, reply]));
    const log = path.join(dir, "log");
    const answersFile = path.join(dir, "answers.json");
    const gh = path.join(dir, "gh");
    writeFileSync(log, "");
    writeFileSync(answersFile, JSON.stringify(full));
    writeFileSync(gh, GH);
    chmodSync(gh, 0o755);
    const r = spawnSync("bash", [script, "monte3l/m3l-x", "--apply"], {
      encoding: "utf8",
      env: { ...process.env, PATH: `${dir}${path.delimiter}${process.env.PATH}`, LOG: log, ANSWERS: answersFile },
    });
    const written = readFileSync(log, "utf8")
      .split("\n")
      .filter((line) => line.startsWith("POST repos/monte3l/m3l-x/rulesets "))
      .map((line) => JSON.parse(line.slice(line.indexOf("{"))));
    return { status: r.status, out: r.stdout, err: r.stderr, main: written.find((ruleset) => ruleset.name === "main"), written };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const types = (ruleset) => ruleset.rules.map((rule) => rule.type);
const strict = (ruleset) =>
  ruleset.rules.find((rule) => rule.type === "required_status_checks").parameters.strict_required_status_checks_policy;
const reachedTheEnd = /stop after the rulesets/;

describe("a failed read of the workflows", () => {
  const failures = {
    "the list": { "/contents/.github/workflows": { status: 502 } },
    "the list, refused": { "/contents/.github/workflows": { status: 403 } },
    "one file": { "/contents/.github/workflows/verify.yml": { status: 502 } },
  };
  for (const [what, answers] of Object.entries(failures)) {
    it(`stops the script before any ruleset is written: ${what}`, () => {
      const { status, out, err, written } = apply({ answers });
      assert.deepEqual(written, []);
      assert.equal(status, 3);
      assert.match(err, /error: could not (list|read) the workflow/);
      assert.doesNotMatch(err, reachedTheEnd);
      assert.doesNotMatch(out, /ruleset/);
    });
  }

  it("does not stop a repository that has no workflows (404)", () => {
    const { err, main } = apply({ answers: { "/contents/.github/workflows": { status: 404 } } });
    assert.match(err, reachedTheEnd);
    assert.ok(main);
  });

  it("still finds a workflow that lacks merge_group", () => {
    const answers = { "/contents/.github/workflows/verify.yml": file(VERIFY.replace("  merge_group:\n", "")) };
    const { out, main } = apply({ answers });
    assert.match(out, /DRIFT  ruleset: main: not applied: its merge queue/);
    assert.equal(main, undefined);
  });
});

describe("the code_scanning rule and CodeQL", () => {
  it("writes the main ruleset with the rule when default setup is configured", () => {
    const { err, main } = apply();
    assert.match(err, reachedTheEnd);
    assert.ok(types(main).includes("code_scanning"));
  });

  const off = { "not configured": ok({ state: "not-configured" }), "refused (403)": { status: 403 }, "not found (404)": { status: 404 } };
  for (const [what, reply] of Object.entries(off)) {
    it(`leaves the main ruleset alone and names the step: ${what}`, () => {
      const { out, err, main, written } = apply({ answers: { "/code-scanning/default-setup": reply } });
      assert.equal(main, undefined);
      assert.match(out, /DRIFT  ruleset: main: not applied: its code_scanning rule would block every pull request/);
      assert.match(out, /gh api -X PATCH repos\/monte3l\/m3l-x\/code-scanning\/default-setup -f state=configured/);
      assert.deepEqual(written.map((ruleset) => ruleset.name), ["tags"], "the ruleset without the rule is still written");
      assert.match(err, reachedTheEnd);
    });
  }

  it("stops when the state cannot be read", () => {
    const { status, err, main } = apply({ answers: { "/code-scanning/default-setup": { status: 502 } } });
    assert.equal(main, undefined);
    assert.equal(status, 3);
    assert.match(err, /error: could not read the CodeQL default setup/);
    assert.doesNotMatch(err, reachedTheEnd);
  });
});

describe("an up-to-date branch", () => {
  it("is required in a private repository, which gets no merge queue", () => {
    const { main } = apply({ isPrivate: true });
    assert.ok(!types(main).includes("merge_queue"));
    assert.equal(strict(main), true);
  });

  it("is not required where the merge queue does the same work", () => {
    const { main } = apply();
    assert.ok(types(main).includes("merge_queue"));
    assert.equal(strict(main), false);
  });
});
