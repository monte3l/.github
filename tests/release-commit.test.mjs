// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// A release run can wait for an approval while `main` moves on, so the commit it releases is not always its
// own GITHUB_SHA. A release failed for good that way: a workflow file had changed on `main` in between, and
// GitHub then refuses the tag and the release to a token without `workflows: write`. These tests run the
// workflows' own shell against a stub `gh`, and hold which token each step uses.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { render } from "../bin/lib/template-sync.mjs";

const root = path.join(import.meta.dirname, "..");
const read = (rel) => readFileSync(path.join(root, rel), "utf8");
const FINALIZERS = ["release-finalize.yml", "release-publish.yml"];
const shared = (file) => read(`.github/workflows/${file}`);

const RELEASED = "a".repeat(40);
const LATER = "b".repeat(40);
const TAG_OBJECT = "c".repeat(40);

/** The text of the step named `name`, up to the next step or a line indented less than a step. */
function step(text, name) {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line === `      - name: ${name}`);
  assert.ok(start >= 0, `no step ${name}`);
  let end = lines.findIndex((line, i) => i > start && /^( {6}- | {0,5}\S)/.test(line));
  if (end < 0) end = lines.length;
  return lines.slice(start, end).join("\n");
}

/** The shell of a step's `run: |` block. */
function script(block) {
  const lines = block.split("\n");
  const at = lines.findIndex((line) => line === "        run: |");
  assert.ok(at >= 0, "no run block");
  const body = [];
  for (const line of lines.slice(at + 1)) {
    if (line !== "" && !line.startsWith("          ")) break;
    body.push(line.slice(10));
  }
  return body.join("\n");
}

/**
 * Runs `program` with a `gh` that answers from `world`, a map of API path to JSON. Like the real one it
 * applies --jq. `head`, when given, is what a stub `git rev-parse HEAD` prints. A path the world lacks fails.
 */
function run(program, world, { env = {}, head } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "release-commit-"));
  try {
    writeFileSync(path.join(dir, "world.json"), JSON.stringify(world));
    writeFileSync(
      path.join(dir, "gh"),
      `#!/usr/bin/env bash
set -euo pipefail
url="" filter=.
while (($#)); do
  case "$1" in
    --jq) filter="$2"; shift ;;
    repos/*) url="$1" ;;
  esac
  shift
done
answer="$(jq -ce --arg url "$url" '.[$url]' "$WORLD")" || { echo "HTTP 404: $url" >&2; exit 1; }
jq -r "$filter" <<<"$answer"
`,
    );
    writeFileSync(path.join(dir, "git"), `#!/usr/bin/env bash\n[[ "$*" == "rev-parse HEAD" ]] && echo "${head ?? ""}"\n`);
    for (const tool of ["gh", "git"]) chmodSync(path.join(dir, tool), 0o755);
    const output = path.join(dir, "output");
    writeFileSync(output, "");
    // `bash -e` is how Actions runs a step with no `shell:`.
    const result = spawnSync("bash", ["-e", "-c", program], {
      encoding: "utf8",
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, WORLD: path.join(dir, "world.json"), GITHUB_OUTPUT: output, ...env },
    });
    return { status: result.status, text: result.stdout + result.stderr, output: readFileSync(output, "utf8") };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const REPO = "repos/monte3l/m3l-x";

/** What GitHub answers for a good draft of v1.8.0 at RELEASED, with `main` already further on. */
function world(changes = {}) {
  return {
    [`${REPO}/releases?per_page=100`]: [
      { id: 7, tag_name: "v1.7.0", target_commitish: LATER, assets: [] },
      { id: 8, tag_name: "v1.8.0", target_commitish: RELEASED, assets: [{}] },
    ],
    [`${REPO}/git/ref/tags/v1.8.0`]: { object: { sha: RELEASED, type: "commit" } },
    [`${REPO}/compare/${RELEASED}...main`]: { status: "ahead" },
    ...changes,
  };
}

/** Runs the draft check of `file` from a run at `runSha` whose caller passed `builtSha`. */
function checkDraft(file, changes, runSha = LATER, builtSha = RELEASED) {
  const env = { GITHUB_REPOSITORY: "monte3l/m3l-x", GITHUB_SHA: runSha, TAG: "v1.8.0", DEFAULT_BRANCH: "main", BUILT_SHA: builtSha };
  return run(script(step(shared(file), "Find the draft and check its tag")), world(changes), { env });
}

for (const file of FINALIZERS) {
  test(`${file}: a release whose workflow files changed on main after its commit passes the check`, () => {
    // The run's own commit is the later one that changed the workflows.
    const result = checkDraft(file);
    assert.equal(result.status, 0, result.text);
    assert.equal(result.output, `id=8\nsha=${RELEASED}\n`);
  });

  test(`${file}: a release of the run's own commit, still the tip of main, passes`, () => {
    const result = checkDraft(file, { [`${REPO}/compare/${RELEASED}...main`]: { status: "identical" } }, RELEASED);
    assert.equal(result.status, 0, result.text);
  });

  test(`${file}: a tag that is not at the released commit stops the release, even at the run's own commit`, () => {
    const result = checkDraft(file, { [`${REPO}/git/ref/tags/v1.8.0`]: { object: { sha: LATER, type: "commit" } } });
    assert.equal(result.status, 1);
    assert.match(result.text, /not at the released commit/);
    assert.equal(result.output, "");
  });

  test(`${file}: assets built from the run's commit instead of the released one stop the release`, () => {
    // A caller that names no commit built from its own run's, which is right only when that is the released one.
    const silent = checkDraft(file, {}, LATER, "");
    assert.equal(silent.status, 1);
    assert.match(silent.text, /not from the released commit/);
    assert.equal(silent.output, "");
    assert.equal(checkDraft(file, {}, LATER, LATER).status, 1);
    assert.equal(checkDraft(file, {}, RELEASED, "").status, 0);
    // With no assets there is nothing built from the wrong commit.
    const releases = [{ id: 8, tag_name: "v1.8.0", target_commitish: RELEASED, assets: [] }];
    assert.equal(checkDraft(file, { [`${REPO}/releases?per_page=100`]: releases }, LATER, "").status, 0);
  });

  test(`${file}: an annotated tag is followed to its commit`, () => {
    const annotated = { [`${REPO}/git/ref/tags/v1.8.0`]: { object: { type: "tag", sha: TAG_OBJECT } } };
    const at = (sha) => checkDraft(file, { ...annotated, [`${REPO}/git/tags/${TAG_OBJECT}`]: { object: { sha, type: "commit" } } });
    assert.equal(at(RELEASED).status, 0);
    assert.equal(at(LATER).status, 1);
  });

  test(`${file}: a released commit that is not on main stops the release`, () => {
    for (const status of ["diverged", "behind"]) {
      const result = checkDraft(file, { [`${REPO}/compare/${RELEASED}...main`]: { status } });
      assert.equal(result.status, 1, status);
      assert.match(result.text, /is not on main/);
    }
  });

  test(`${file}: a draft that names a branch, a missing draft and a failed call all stop the release`, () => {
    const releases = `${REPO}/releases?per_page=100`;
    const branch = checkDraft(file, { [releases]: [{ id: 8, tag_name: "v1.8.0", target_commitish: "main", assets: [] }] });
    assert.equal(branch.status, 1);
    assert.match(branch.text, /names no commit/);
    assert.match(checkDraft(file, { [releases]: [] }).text, /No release for tag/);
    assert.notEqual(checkDraft(file, { [`${REPO}/compare/${RELEASED}...main`]: undefined }).status, 0);
  });

  test(`${file}: it publishes with an App token that may touch workflows, made after every other step`, () => {
    const text = shared(file);
    const mint = step(text, "Mint a token to publish with");
    assert.match(mint, /permission-contents: write/);
    assert.match(mint, /permission-workflows: write/);
    assert.match(mint, /repositories: \$\{\{ github\.event\.repository\.name \}\}/);
    assert.match(step(text, "Publish the release"), /GH_TOKEN: \$\{\{ steps\.app-token\.outputs\.token \}\}/);
    const job = text.slice(text.indexOf("\n  publish:"), text.indexOf("\n  notify:"));
    const names = [...job.matchAll(/^ {6}- name: (.+)$/gm)].map((match) => match[1]);
    assert.deepEqual(names.slice(-2), ["Mint a token to publish with", "Publish the release"]);
    // The App keys exist only in this environment.
    assert.match(job, /^ {4}environment: release$/m);
  });

  test(`${file}: both App secrets are required, and the dispatch names the released commit`, () => {
    const text = shared(file);
    const secrets = text.slice(text.indexOf("    secrets:"), text.indexOf("\npermissions:"));
    assert.equal(secrets.match(/required: true/g)?.length, 2);
    assert.match(step(text, "Dispatch release-published"), /SHA: \$\{\{ needs\.publish\.outputs\.sha \}\}/);
    assert.doesNotMatch(step(text, "Dispatch release-published"), /GITHUB_SHA/);
  });
}

test("release-prepare.yml asks for workflows: write, for this repository only", () => {
  const mint = step(shared("release-prepare.yml"), "Mint a token for this repository only");
  assert.match(mint, /permission-workflows: write/);
  assert.match(mint, /repositories: \$\{\{ github\.event\.repository\.name \}\}/);
});

const SWITCH = "Switch to the released commit, which must be on the default branch";

/** The steps of the template's assets job, each as its text. A comment above a step belongs to the one before it. */
function assetsSteps() {
  const template = read("workflow-templates/release.yml");
  const job = template.slice(template.indexOf("\n  assets:"), template.indexOf("\n  finalize:"));
  return job.split(/^(?= {6}- )/m).slice(1);
}

test("the template's assets job builds the released commit, not the run's", () => {
  const steps = assetsSteps();
  // Read from outputs_json, which every pin of release-prepare.yml has: a missing output would be an empty SHA.
  assert.match(steps[1], /^ {10}RELEASED_SHA: \$\{\{ fromJSON\(needs\.prepare\.outputs\.outputs_json\)\.sha \}\}$/m);
  assert.doesNotMatch(steps.join(""), /github\.sha|GITHUB_SHA/);
});

test("the template's assets job checks out the default branch with its history, and switches in the next step", () => {
  const steps = assetsSteps();
  assert.match(steps[0], /^ {6}- uses: actions\/checkout@[0-9a-f]{40} /);
  assert.match(steps[0], /^ {10}ref: \$\{\{ github\.event\.repository\.default_branch \}\}$/m);
  assert.match(steps[0], /^ {10}fetch-depth: 0$/m);
  assert.ok(steps[1].startsWith(`      - name: ${SWITCH}\n`));
  assert.equal(steps.join("").match(/actions\/checkout@/g).length, 1);
});

test("the template's switch takes a commit on the default branch, and refuses any other and anything but a full SHA", () => {
  const program = script(step(read("workflow-templates/release.yml"), SWITCH));
  const dir = mkdtempSync(path.join(tmpdir(), "release-switch-"));
  // The person's own git config must not change what the step does.
  const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
  const git = (...args) => {
    const result = spawnSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], { cwd: dir, encoding: "utf8", env });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  const commit = (message) => {
    git("-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", message);
    return git("rev-parse", "HEAD");
  };
  const runSwitch = (sha) => {
    git("checkout", "-q", "main");
    const result = spawnSync("bash", ["-e", "-c", program], { cwd: dir, encoding: "utf8", env: { ...env, RELEASED_SHA: sha } });
    return { status: result.status, text: result.stdout + result.stderr, head: git("rev-parse", "HEAD") };
  };
  try {
    git("init", "-q", "-b", "main");
    const first = commit("one");
    const tip = commit("two");
    git("checkout", "-q", "-b", "side", first);
    const side = commit("side");
    for (const sha of [tip, first]) {
      const result = runSwitch(sha);
      assert.equal(result.status, 0, result.text);
      assert.equal(result.head, sha);
    }
    for (const [sha, message] of [
      [side, /is not in the history of the default branch/],
      ["d".repeat(40), /is not in the history of the default branch/],
      ["", /not a commit/],
      ["main", /not a commit/],
      [first.slice(0, 7), /not a commit/],
    ]) {
      const result = runSwitch(sha);
      assert.equal(result.status, 1, `'${sha}' was accepted`);
      assert.match(result.text, message);
      assert.equal(result.head, tip);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the template tells finalize which commit was built, with and without the assets job", () => {
  for (const flags of [[], ["assets"]]) {
    const text = render(read("workflow-templates/release.yml"), { flags });
    const finalize = text.slice(text.indexOf("\n  finalize:"));
    assert.match(finalize, /^ {6}built-sha: \$\{\{ fromJSON\(needs\.prepare\.outputs\.outputs_json\)\.sha \}\}$/m);
  }
});

test("the template pins prepare and finalize to the same commit", () => {
  // A finalize pin from before `built-sha` existed fails the run at startup.
  const pins = [...read("workflow-templates/release.yml").matchAll(/uses: .*\/release-([a-z]+)\.yml@([0-9a-f]{40}) #/g)];
  assert.deepEqual(
    pins.map((pin) => pin[1]),
    ["prepare", "finalize"],
  );
  assert.equal(pins[0][2], pins[1][2]);
});

test("the template's tag check compares the tag with the commit that was checked out", () => {
  const program = script(step(read("workflow-templates/release.yml"), "Check that the release tag points at the commit that was built"));
  const env = { REPOSITORY: "monte3l/m3l-x", GITHUB_SHA: LATER, TAG: "v1.8.0" };
  assert.equal(run(program, world(), { env, head: RELEASED }).status, 0);
  const wrong = run(program, world(), { env, head: LATER });
  assert.equal(wrong.status, 1);
  assert.match(wrong.text, /Release tag does not match the build/);
});
