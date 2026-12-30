// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// The baseline items that keep Dependabot auto-merge working: `Dependabot: grouped updates` and
// `merge queue: required checks` of apply-repo-baseline.sh, taken out of the script and run under its own
// shell options. The required job names come from the real blueprint/rulesets/main-branch.json, so a check
// added to the ruleset is covered without editing this test. Also: the template and this repository's copy,
// and the ruleset and settings the feature needs.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

const root = path.join(import.meta.dirname, "..");
const script = readFileSync(path.join(root, "bin", "apply-repo-baseline.sh"), "utf8");
const lines = script.split("\n");
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

/** The text of `name() { ... }` as it is in the script, at any indent. */
function definition(name) {
  const start = lines.findIndex((line) => line.trimStart().startsWith(`${name}() {`));
  assert.ok(start >= 0, `${name}() is not in the script`);
  const indent = lines[start].length - lines[start].trimStart().length;
  const end = lines.findIndex((line, i) => i > start && line === `${" ".repeat(indent)}}`);
  return lines.slice(start, end + 1).join("\n");
}

/** The assignment line of a variable, as it is in the script. */
function assignment(name) {
  const line = lines.find((l) => l.startsWith(`${name}=`));
  assert.ok(line, `${name}= is not in the script`);
  return line;
}

function bash(body, repo = "m3l-x") {
  const program = `set -eEuo pipefail
trap 'exit 3' ERR
repo=monte3l/${repo} mode=check ok=0 drift=0 skipped=0
here=${JSON.stringify(path.join(root, "blueprint"))}
${definition("skip")}
${body}
echo "counts ok=$ok drift=$drift skipped=$skipped"
`;
  const r = spawnSync("bash", ["-c", program], { encoding: "utf8" });
  return { status: r.status, out: r.stdout, err: r.stderr };
}

function groups(dependabot) {
  const dir = mkdtempSync(path.join(tmpdir(), "dependabot-groups-"));
  const file = path.join(dir, "dependabot.yml");
  writeFileSync(file, dependabot);
  return bash(`dependabot="$(cat ${JSON.stringify(file)})"
${definition("check_dependabot_groups")}
check_dependabot_groups`);
}

/** @param {Record<string, string>} workflows file name to text */
function triggers(workflows, repo) {
  const dir = mkdtempSync(path.join(tmpdir(), "merge-group-"));
  const calls = Object.entries(workflows).map(([name, text]) => {
    const file = path.join(dir, name);
    writeFileSync(file, text);
    return `note_merge_group ${JSON.stringify(name)} "$(cat ${JSON.stringify(file)})"`;
  });
  return bash(`${assignment("extra_checks")}
${assignment("required_jobs_alt")}
merge_group_missing=""
${definition("note_merge_group")}
${definition("check_merge_queue_triggers")}
${calls.join("\n")}
check_merge_queue_triggers`, repo);
}

const entry = (eco, grouped) =>
  `  - package-ecosystem: ${eco}\n    directory: /\n${grouped ? "    groups:\n      minor-and-patch:\n        update-types: [minor, patch]\n" : ""}`;

describe("Dependabot: grouped updates", () => {
  it("is clean when every entry groups its updates", () => {
    const { status, out, err } = groups(`version: 2\nupdates:\n${entry("github-actions", true)}${entry("npm", true)}`);
    assert.equal(status, 0, err);
    assert.match(out, /OK {5}Dependabot: grouped updates\n/);
    assert.match(out, /counts ok=1 drift=0/);
  });

  it("is drift when an entry has no group, with the counts", () => {
    const { out } = groups(`version: 2\nupdates:\n${entry("github-actions", true)}${entry("npm", false)}`);
    assert.match(out, /DRIFT  Dependabot: grouped updates: 1 of 2 entries group their updates\n/);
  });

  it("does not count an ignore rule's update-types as a group", () => {
    const ignore = `  - package-ecosystem: npm\n    directory: /\n    ignore:\n      - dependency-name: "*"\n        update-types: ["version-update:semver-major"]\n`;
    const { out } = groups(`version: 2\nupdates:\n${entry("github-actions", true)}${ignore}`);
    assert.match(out, /DRIFT  Dependabot: grouped updates: 1 of 2 entries/);
  });

  it("ignores a commented-out entry", () => {
    const { out } = groups(`version: 2\nupdates:\n${entry("github-actions", true)}  # - package-ecosystem: npm\n`);
    assert.match(out, /OK {5}Dependabot: grouped updates\n/);
  });

  it("skips a repository with no entry, and the starter is clean", () => {
    assert.match(groups("").out, /counts ok=0 drift=0 skipped=1/);
    assert.match(groups(read("blueprint/files/dependabot.yml")).out, /OK {5}Dependabot: grouped updates\n/);
    assert.match(groups(read(".github/dependabot.yml")).out, /OK {5}Dependabot: grouped updates\n/);
  });
});

describe("merge queue: required checks", () => {
  const job = (name, mergeGroup) =>
    `on:\n  pull_request:\n${mergeGroup ? "  merge_group:\n" : ""}\njobs:\n  x:\n    name: ${name}\n    runs-on: ubuntu-latest\n`;

  it("names each workflow with a required job and no merge_group trigger", () => {
    const { status, out, err } = triggers({
      "verify.yml": job("verify", false),
      "dco.yml": job("DCO sign-off", true),
      "commit-lint.yml": job("Commit lint", false),
      "labeler.yml": job("Label", false),
    });
    assert.equal(status, 0, err);
    assert.match(out, /DRIFT  merge queue: required checks: verify\.yml, commit-lint\.yml run a required check/);
    assert.match(out, /counts ok=0 drift=1/);
  });

  it("finds a required job by a quoted name or by its job id, and reads a flow-style on: list", () => {
    const quoted = `on:\n  pull_request:\njobs:\n  x:\n    name: "Secret scan" # the required check\n`;
    const byId = `on:\n  pull_request:\njobs:\n  verify:\n    runs-on: ubuntu-latest\n`;
    const flow = `on: [pull_request, merge_group]\njobs:\n  x:\n    name: Commit lint\n`;
    const { out } = triggers({ "a.yml": quoted, "b.yml": byId, "c.yml": flow });
    assert.match(out, /DRIFT  merge queue: required checks: a\.yml, b\.yml run/);
  });

  it("is clean for this repository's own workflows", () => {
    const names = ["verify", "dco", "commit-lint", "gitleaks", "secret-scan", "dependency-review", "labeler"];
    const files = Object.fromEntries(names.map((n) => [`${n}.yml`, read(`.github/workflows/${n}.yml`)]));
    assert.match(triggers(files).out, /OK {5}merge queue: required checks\n/);
  });
});

/** Runs the script's rulesets section against a repository with no ruleset; settle only records its label. */
function rulesets({ mode, missing = "", isPrivate = false }) {
  const section = script.slice(script.indexOf("# --- rulesets"), script.indexOf("# --- labels"));
  return bash(`mode=${mode} private=${isPrivate} merge_group_missing=${JSON.stringify(missing)}
${assignment("extra_checks")}
gh() { echo '[]'; }
settle() { printf 'SETTLE %s %s\\n' "$1" "$(jq -c '[.rules[]? | .type]' <<<"\${6:-{\"rules\":[]}}")"; }
${section}`);
}

describe("--apply and the merge queue", () => {
  it("does not apply a ruleset with a merge queue while a required check misses merge_group", () => {
    const { status, out, err } = rulesets({ mode: "apply", missing: "verify.yml, " });
    assert.equal(status, 0, err);
    assert.match(out, /DRIFT  ruleset: main: not applied: its merge queue would stop every merge until verify\.yml listen/);
    assert.doesNotMatch(out, /SETTLE ruleset: main/);
  });

  it("applies it once the triggers are there, and a check run still reports it", () => {
    assert.match(rulesets({ mode: "apply" }).out, /SETTLE ruleset: main .*"merge_queue"/);
    assert.match(rulesets({ mode: "check", missing: "verify.yml, " }).out, /SETTLE ruleset: main/);
  });

  it("leaves the merge queue out of a private repository's ruleset", () => {
    const { out } = rulesets({ mode: "apply", isPrivate: true, missing: "verify.yml, " });
    assert.match(out, /SKIP {3}ruleset: main: merge queue/);
    assert.match(out, /SETTLE ruleset: main /);
    assert.doesNotMatch(out, /SETTLE ruleset: main .*merge_queue/);
  });
});

describe("extra required checks (blueprint/extra-required-checks.json)", () => {
  const extra = JSON.parse(read("blueprint/extra-required-checks.json"));
  const projects = JSON.parse(read("blueprint/projects.json")).map((p) => p.repo);
  const main = () => JSON.parse(read("blueprint/rulesets/main-branch.json"));
  const tags = () => JSON.parse(read("blueprint/rulesets/tags.json"));
  const checks = (ruleset) => ruleset.rules.find((r) => r.type === "required_status_checks").parameters.required_status_checks;

  /** The ruleset bodies the script would send for a repository, by ruleset name. */
  function planned(repo) {
    const section = script.slice(script.indexOf("# --- rulesets"), script.indexOf("# --- labels"));
    const { status, out, err } = bash(
      `private=false merge_group_missing=""
${assignment("extra_checks")}
gh() { echo '[]'; }
settle() { jq -c . <<<"$6"; }
${section}`,
      repo,
    );
    assert.equal(status, 0, err);
    const bodies = out.split("\n").filter((line) => line.startsWith("{")).map((line) => JSON.parse(line));
    return Object.fromEntries(bodies.map((body) => [body.name, body]));
  }

  it("adds Replay to the main ruleset of m3l-groundwork, after the shared checks, and changes nothing else", () => {
    const want = main();
    checks(want).push({ context: "Replay", integration_id: 15368 });
    assert.deepEqual(planned("m3l-groundwork"), { main: want, tags: tags() });
  });

  it("leaves the rulesets of every other repository as the blueprint files have them", () => {
    const others = projects.filter((repo) => !(repo in extra));
    assert.ok(others.length > 0);
    for (const repo of others) assert.deepEqual(planned(repo), { main: main(), tags: tags() }, repo);
  });

  it("expects merge_group of an extra check's workflow, only where the check is required", () => {
    const workflows = { "replay.yml": "on:\n  pull_request:\njobs:\n  gate:\n    name: Replay\n" };
    assert.match(triggers(workflows, "m3l-groundwork").out, /DRIFT  merge queue: required checks: replay\.yml run/);
    assert.match(triggers(workflows).out, /OK {5}merge queue: required checks\n/);
  });

  it("names a known repository, a check the ruleset does not already require, and a reason", () => {
    const shared = checks(main()).map((c) => c.context);
    for (const [repo, entries] of Object.entries(extra)) {
      assert.ok(projects.includes(repo), `${repo} is not in blueprint/projects.json`);
      for (const [context, reason] of Object.entries(entries)) {
        assert.ok(!shared.includes(context), `${repo}: ${context} is already in the ruleset`);
        assert.ok(typeof reason === "string" && reason.length > 20, `${repo}: ${context} needs a reason`);
      }
    }
  });
});

describe("the template and the blueprint", () => {
  const template = read("workflow-templates/dependabot-automerge.yml");

  it("pins the shared workflow by SHA and passes the two secrets by name, never inherit", () => {
    assert.match(template, /uses: monte3l\/\.github\/\.github\/workflows\/dependabot-merge\.yml@[0-9a-f]{40} /);
    assert.match(template, /DEPENDABOT_APP_CLIENT_ID: \$\{\{ secrets\.DEPENDABOT_APP_CLIENT_ID \}\}/);
    assert.match(template, /DEPENDABOT_APP_PRIVATE_KEY: \$\{\{ secrets\.DEPENDABOT_APP_PRIVATE_KEY \}\}/);
    const code = template.split("\n").filter((line) => !/^\s*#/.test(line)).join("\n");
    assert.doesNotMatch(code, /secrets: inherit|pull_request_target|github\.actor/);
  });

  it("matches the baseline item's pattern, and this repository's copy differs only in the default branch", () => {
    assert.match(script, /report_workflow "Dependabot auto-merge"/);
    assert.equal(read(".github/workflows/dependabot-automerge.yml"), template.replaceAll("$default-branch", "main"));
  });

  // Gitleaks is no longer required, but a repository whose live ruleset still asks for it needs its answer in the queue.
  it("every required-check template listens to merge_group", () => {
    for (const name of ["verify", "dco", "commit-lint", "gitleaks", "secret-scan", "dependency-review"]) {
      assert.match(read(`workflow-templates/${name}.yml`), /^ {2}merge_group:$/m, name);
    }
  });

  it("the ruleset requires Secret scan and not Gitleaks, and a template job has the name of every required check", () => {
    const { rules } = JSON.parse(read("blueprint/rulesets/main-branch.json"));
    const checks = rules.find((r) => r.type === "required_status_checks").parameters.required_status_checks;
    const required = checks.map((c) => c.context);
    assert.deepEqual(required, ["verify", "Dependency Review", "Secret scan", "DCO sign-off", "Commit lint"]);
    assert.ok(checks.every((c) => c.integration_id === 15368), "each is a GitHub Actions check");
    const templates = ["verify", "dco", "commit-lint", "secret-scan", "dependency-review"].map((n) => read(`workflow-templates/${n}.yml`));
    const jobs = templates.flatMap((text) => text.split("\n").flatMap((line) => line.match(/^ {4}name: (.+)$/)?.[1] ?? line.match(/^ {2}(verify):$/)?.[1] ?? []));
    for (const name of required) assert.ok(jobs.includes(name), `no template job is named ${name}`);
  });

  it("the PR-only checks skip their work in the merge queue but still report", () => {
    for (const name of ["dco", "commit-lint", "gitleaks", "secret-scan", "dependency-review"]) {
      const text = read(`workflow-templates/${name}.yml`);
      assert.match(text, /- name: Pass in the merge queue\n\s+if: github\.event_name == 'merge_group'/, name);
      const steps = text.slice(text.indexOf("    steps:\n")).split(/\n {6}- /).slice(2);
      for (const step of steps) assert.match(step, /\n\s+if: github\.event_name != 'merge_group'/, `${name}: ${step.split("\n")[0]}`);
    }
  });

  it("the ruleset merges through a queue, with one approval that an App can give", () => {
    const ruleset = JSON.parse(read("blueprint/rulesets/main-branch.json"));
    const rule = (type) => ruleset.rules.find((r) => r.type === type);
    assert.ok(rule("merge_queue"), "merge_queue rule");
    assert.equal(rule("pull_request").parameters.require_code_owner_review, false);
    assert.equal(rule("pull_request").parameters.required_approving_review_count, 1);
    assert.equal(rule("pull_request").parameters.require_last_push_approval, true);
    assert.equal(JSON.parse(read("blueprint/repo-settings.json")).allow_auto_merge, true);
  });

  it("gates CodeQL through merge protection, not a required check the merge queue would wait for", () => {
    // CodeQL default setup never reports on a merge_group commit, so a required CodeQL check stalls the queue.
    const ruleset = JSON.parse(read("blueprint/rulesets/main-branch.json"));
    const rule = (type) => ruleset.rules.find((r) => r.type === type);
    const checks = rule("required_status_checks").parameters.required_status_checks;
    assert.deepEqual(checks.filter((c) => c.context === "CodeQL" || c.integration_id !== 15368), []);
    assert.deepEqual(rule("code_scanning")?.parameters.code_scanning_tools, [
      { tool: "CodeQL", alerts_threshold: "errors", security_alerts_threshold: "high_or_higher" },
    ]);
    const types = ruleset.rules.map((r) => r.type);
    assert.deepEqual(types, [...types].sort(), "rules sorted by type");
  });

  it("applies the code_scanning rule like any other: the ruleset body carries it", () => {
    assert.match(rulesets({ mode: "apply" }).out, /SETTLE ruleset: main .*"code_scanning"/);
  });
});
