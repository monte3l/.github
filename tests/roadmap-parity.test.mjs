// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// The roadmap parity check: the rules (bin/lib/roadmap-parity.mjs) on their own, then the command
// (bin/roadmap-parity.mjs) against a stub `gh`, so nothing here talks to GitHub. This repository is public,
// so the tests also hold the command to publishing counts only.
// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { RULES, detailedSummary, parityFindings, publicSummary } from "../bin/lib/roadmap-parity.mjs";
import { roadmapEntries } from "../bin/lib/roadmap.mjs";

const root = path.join(import.meta.dirname, "..");
const TODAY = "2026-11-30";

/** A ROADMAP with the five sections. `sections` replaces the body of named ones. */
const roadmap = (sections = {}) => {
  const body = { Now: "x", "Next 12 months": "x", "Known limits": "x", Unverified: "x", "What this project will not do": "x", ...sections };
  const heads = Object.entries(body).map(([name, text]) => `## ${name}\n\n${text}\n`);
  return `---\nreviewed: 2026-11-01\n---\n\n# Roadmap\n\n${heads.join("\n")}`;
};

const find = (text, issues = [], extra = {}) =>
  parityFindings({ repo: "m3l-x", owner: "monte3l", roadmap: text, issues, stateOf: () => null, today: TODAY, staleDays: 90, ...extra });
const rules = (findings) => findings.map((f) => f.rule);
const issue = (number, state = "open", type = null) => ({ number, state, type });

test("every rule has a sentence, and the policy document names each one", () => {
  const tracking = readFileSync(path.join(root, "blueprint", "tracking.md"), "utf8");
  for (const rule of Object.keys(RULES)) {
    assert.ok(RULES[rule].length > 10, rule);
    assert.ok(tracking.includes(`\`${rule}\``), `blueprint/tracking.md does not name ${rule}`);
  }
});

test("a repository with no ROADMAP is a finding, and nothing else is looked at", () => {
  assert.deepEqual(find(null, [issue(1, "open", "Feature")]), [{ rule: "missing", repo: "m3l-x", ref: "ROADMAP" }]);
});

test("a roadmap and issues that agree have no findings", () => {
  const text = roadmap({
    Now: "- **Ship it.** Tracked in #1.\n- **Keep the gates green.** ongoing: true",
    Unverified: "- **A claim.** checked: 2026-11-01, see #2.",
  });
  assert.deepEqual(find(text, [issue(1, "open", "Feature"), issue(2, "open", "Verify")]), []);
});

test("now-unlinked: a Now entry with no issue, unless it is ongoing", () => {
  const text = roadmap({ Now: "- **Linked.** #1\n- **Unlinked.** nothing\n- **Standing.** ongoing: true" });
  assert.deepEqual(find(text, [issue(1)]).map((f) => [f.rule, f.ref]), [["now-unlinked", "Unlinked"]]);
});

test("now-unlinked is for Now only: an unlinked Next or limit entry is fine", () => {
  assert.deepEqual(find(roadmap({ "Next 12 months": "- **Later.** no issue yet", "Known limits": "- **A limit.** accepted" })), []);
});

test("ongoing is the key, not the word", () => {
  const text = roadmap({ Now: "- **Unlinked.** This is ongoing maintenance and a `ongoing: true` example." });
  assert.deepEqual(rules(find(text)), ["now-unlinked"]);
});

test("now-unlinked: a tracker item is enough, so work tracked privately needs no public issue", () => {
  const text = roadmap({ Now: "- **Tracked.** tracker: M3L-12\n- **Two.** tracker: M3L-12, M3L-13\n- **Unlinked.** nothing" });
  assert.deepEqual(find(text).map((f) => [f.rule, f.ref]), [["now-unlinked", "Unlinked"]]);
});

test("a tracker marker needs a key: the word, an empty value, a lowercase key, a glued suffix and a code span do not count", () => {
  const text = roadmap({
    Now: [
      "- **Word.** the tracker: what it holds",
      "- **Empty.** tracker:",
      "- **Quoted.** the `tracker: M3L-12` key",
      "- **Lower.** tracker: m3l-12",
      "- **Glued.** tracker: M3L-12abc",
      "- **Longer.** tracker: CVE-2026-1234",
    ].join("\n"),
  });
  assert.deepEqual(rules(find(text)), Array(6).fill("now-unlinked"));
});

test("link-closed: a closed issue beside a tracker item is not stale, a closed issue alone still is", () => {
  const text = roadmap({ Now: "- **Moved.** #1, tracker: M3L-12\n- **Stale.** #1" });
  assert.deepEqual(find(text, [issue(1, "closed")]).map((f) => [f.rule, f.ref]), [["link-closed", "Stale"]]);
});

test("claim-aged: an old claim with a tracker item is still being followed", () => {
  const text = roadmap({ Unverified: "- **Tracked.** checked: 2026-01-01, tracker: M3L-12\n- **Dropped.** checked: 2026-01-01" });
  assert.deepEqual(find(text).map((f) => [f.rule, f.ref]), [["claim-aged", "Dropped"]]);
});

test("a tracker item is not an issue link: it does not list an open Feature for work-unlisted", () => {
  const text = roadmap({ Now: "- **A.** tracker: M3L-12" });
  assert.deepEqual(rules(find(text, [issue(1, "open", "Feature")])), ["work-unlisted"]);
});

test("link-closed: every linked issue closed, in Now, Next, limits and claims, but not when one is open", () => {
  const text = roadmap({
    Now: "- **Done.** #1",
    "Next 12 months": "- **Mixed.** #1 and #2",
    "Known limits": "- **Fix landed.** #1",
    Unverified: "- **Settled.** #1 checked: 2026-11-20",
    "What this project will not do": "- **Never.** #1",
  });
  const found = find(text, [issue(1, "closed"), issue(2, "open")]);
  assert.deepEqual(found.map((f) => f.ref), ["Done", "Fix landed", "Settled"]);
  assert.ok(found.every((f) => f.rule === "link-closed"));
});

test("a link to a pull request, another owner or an unread issue is never a finding", () => {
  const text = roadmap({ Now: "- **A.** #99 and anthropics/claude-code#5 and monte3l/other#7 and [pr](https://github.com/monte3l/m3l-x/pull/3)" });
  assert.deepEqual(find(text, [issue(1, "closed")]), []);
});

test("a link to another repository of the organization uses what was read there", () => {
  const text = roadmap({ Now: "- **A.** monte3l/m3l-y#7" });
  const closed = find(text, [], { stateOf: (repo, number) => (repo === "m3l-y" && number === 7 ? "closed" : null) });
  assert.deepEqual(rules(closed), ["link-closed"]);
  assert.deepEqual(find(text, [], { stateOf: () => "open" }), []);
});

test("work-unlisted: an open Feature or Task that no Now or Next entry links", () => {
  const text = roadmap({ Now: "- **A.** #1", "Next 12 months": "- **B.** #2", "Known limits": "- **C.** #3" });
  const issues = [issue(1, "open", "Feature"), issue(2, "open", "Task"), issue(3, "open", "Task"), issue(4, "open", "Feature"), issue(5, "closed", "Task")];
  assert.deepEqual(find(text, issues).map((f) => [f.rule, f.ref]), [["work-unlisted", "#3"], ["work-unlisted", "#4"]]);
});

test("work-unlisted ignores a Bug, a Gap, a Debt, a Verify and an issue with no type", () => {
  const text = roadmap();
  const issues = ["Bug", "Gap", "Debt", "Verify", null].map((type, i) => issue(i + 1, "open", type));
  assert.deepEqual(find(text, issues), []);
});

test("a link from another repository's roadmap does not list this repository's issue", () => {
  const text = roadmap({ Now: "- **A.** monte3l/m3l-y#1" });
  assert.deepEqual(rules(find(text, [issue(1, "open", "Feature")])), ["work-unlisted"]);
});

test("claim-undated: an Unverified entry with no checked date, in a bullet or a table row", () => {
  const text = roadmap({ Unverified: "- **Bullet.** no date\n\n| Claim | Source | Date |\n| --- | --- | --- |\n| Row | someone | |\n| Dated row | someone | 2026-11-20 |" });
  assert.deepEqual(find(text).map((f) => [f.rule, f.ref]), [["claim-undated", "Bullet"], ["claim-undated", "Row"]]);
});

test("claim-aged: checked more than the limit ago, unless an open issue tracks it", () => {
  const text = roadmap({ Unverified: "- **Old.** checked: 2026-08-01\n- **Tracked.** checked: 2026-08-01 #1\n- **Edge.** checked: 2026-09-01\n- **Fresh.** checked: 2026-11-29" });
  assert.deepEqual(find(text, [issue(1, "open")]).map((f) => [f.rule, f.ref]), [["claim-aged", "Old"]]);
  assert.equal(find(text, [issue(1, "open")], { staleDays: 1000 }).length, 0, "the limit is a parameter");
});

test("claim-aged counts days exactly: 90 days is not over the limit, 91 is", () => {
  const ninety = "2026-09-01"; // 2026-11-30 minus 90 days
  assert.deepEqual(find(roadmap({ Unverified: `- **A.** checked: ${ninety}` })), []);
  assert.deepEqual(rules(find(roadmap({ Unverified: "- **A.** checked: 2026-08-31" }))), ["claim-aged"]);
});

test("revisit-passed: a revisit date before today, in any section", () => {
  const text = roadmap({ "Known limits": "- **Clock.** revisit: 2026-11-29\n- **Later.** revisit: 2027-01-09\n- **Today.** revisit: 2026-11-30" });
  assert.deepEqual(find(text).map((f) => [f.rule, f.ref]), [["revisit-passed", "Clock"]]);
});

test("revisit-passed: an entry that names a tracker item is not read, its date lives in the tracker", () => {
  const text = roadmap({ "Known limits": "- **Tracked.** revisit: 2026-11-01 (tracker: M3L-12)\n- **Plain.** revisit: 2026-11-01" });
  assert.deepEqual(find(text).map((f) => [f.rule, f.ref]), [["revisit-passed", "Plain"]]);
});

test("a finding carries the line of its entry", () => {
  const text = roadmap({ Now: "- **Unlinked.** nothing" });
  const [finding] = find(text);
  assert.equal(text.split("\n")[finding.line - 1].startsWith("- **Unlinked.**"), true);
});

test("the public summary is counts only: no repository, entry or issue in it", () => {
  const findings = [
    { rule: "now-unlinked", repo: "m3l-secret", ref: "Secret entry title", line: 3 },
    { rule: "now-unlinked", repo: "m3l-other", ref: "Another", line: 4 },
    { rule: "work-unlisted", repo: "m3l-secret", ref: "#42" },
  ];
  const text = publicSummary(findings, 9);
  assert.match(text, /^3 findings in 2 of 9 repositories\n/);
  assert.match(text, /^ {3}2 {2}now-unlinked:/m);
  assert.match(text, /^ {3}1 {2}work-unlisted:/m);
  for (const name of ["m3l-secret", "m3l-other", "Secret entry title", "#42"]) assert.ok(!text.includes(name), name);
  assert.equal(publicSummary([], 9), "");
});

test("the detailed summary names each finding", () => {
  assert.equal(detailedSummary([{ rule: "now-unlinked", repo: "m3l-x", ref: "A", line: 3 }]), "m3l-x: now-unlinked: A (line 3)\n");
  assert.equal(detailedSummary([]), "");
});

test("the parser reads ongoing from the key only, and not from a code span", () => {
  const text = roadmap({ Now: "- **A.** ongoing: true\n- **B.** ongoing maintenance\n- **C.** the `ongoing: true` key" });
  assert.deepEqual(roadmapEntries(text).filter((e) => e.section === "Now").map((e) => e.ongoing), [true, false, false]);
});

test("the parser reads the tracker keys from the key only, once each, and not from a code span", () => {
  const text = roadmap({ Now: "- **A.** tracker: M3L-12\n- **B.** tracker: M3L-12, ABC-3 and tracker: M3L-12\n- **C.** the `tracker: M3L-12` key\n- **D.** no marker" });
  assert.deepEqual(roadmapEntries(text).filter((e) => e.section === "Now").map((e) => e.trackers), [["M3L-12"], ["M3L-12", "ABC-3"], [], []]);
});

// ---- the command ---------------------------------------------------------------------------------------------

/** The command, its libraries and a registry in a throwaway directory, with a `gh` that serves two repositories. */
function setup({ served, issues, registry }) {
  const dir = mkdtempSync(path.join(tmpdir(), "roadmap-parity-"));
  mkdirSync(path.join(dir, "bin", "lib"), { recursive: true });
  mkdirSync(path.join(dir, "blueprint"));
  cpSync(path.join(root, "bin", "roadmap-parity.mjs"), path.join(dir, "bin", "roadmap-parity.mjs"));
  for (const lib of ["roadmap-parity.mjs", "roadmap.mjs", "knowledge.mjs"]) cpSync(path.join(root, "bin", "lib", lib), path.join(dir, "bin", "lib", lib));
  writeFileSync(path.join(dir, "blueprint", "projects.json"), JSON.stringify(registry ?? [{ repo: "m3l-a" }, { repo: "m3l-b", roadmap: "docs/ROADMAP.md" }]));

  const data = path.join(dir, "served");
  mkdirSync(data, { recursive: true });
  for (const [rel, text] of Object.entries(served)) {
    mkdirSync(path.dirname(path.join(data, rel)), { recursive: true });
    writeFileSync(path.join(data, rel), text);
  }
  for (const [repo, list] of Object.entries(issues)) writeFileSync(path.join(data, `${repo}.issues`), list.map((i) => JSON.stringify(i)).join("\n"));
  const bin = path.join(dir, "stubbin");
  mkdirSync(bin);
  writeFileSync(
    path.join(bin, "gh"),
    `#!/usr/bin/env bash
data=${JSON.stringify(data)}
[[ "$1" == "--version" ]] && { echo "gh version stub"; exit 0; }
[[ -f "$data/FAIL" ]] && { echo "gh: boom for monte3l/m3l-a (HTTP 502)" >&2; exit 1; }
case "$*" in
  "api repos/monte3l/"*"/contents/"*)
    rest="\${2#repos/monte3l/}"; repo="\${rest%%/*}"; file="\${rest#*/contents/}"
    if [[ -f "$data/$repo/$file" ]]; then base64 <"$data/$repo/$file"; else echo "gh: Not Found (HTTP 404)" >&2; exit 1; fi ;;
  "api --paginate repos/monte3l/"*"/issues?"*)
    rest="\${3#repos/monte3l/}"; repo="\${rest%%/*}"
    [[ -f "$data/$repo.issues" ]] && cat "$data/$repo.issues"; exit 0 ;;
  *) echo "unexpected: $*" >&2; exit 1 ;;
esac
`,
  );
  chmodSync(path.join(bin, "gh"), 0o755);
  return { dir, bin, data };
}

function run({ dir, bin }, args = [], { ci = "" } = {}) {
  const findings = path.join(dir, "findings.txt");
  const r = spawnSync("node", [path.join(dir, "bin", "roadmap-parity.mjs"), "--today", TODAY, "--findings", findings, ...args], {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, GITHUB_ACTIONS: ci },
  });
  let file = null;
  try {
    file = readFileSync(findings, "utf8");
  } catch {}
  return { status: r.status, out: r.stdout, err: r.stderr, file };
}

const CLEAN = roadmap({ Now: "- **Ship.** #1" });
const DRIFTED = roadmap({ Now: "- **Secret plan.** nothing", Unverified: "- **Secret claim.** no date" });

test("the command reads each repository at the path it is registered with, and reports by hand with names", () => {
  const env = setup({ served: { "m3l-a/ROADMAP.md": CLEAN, "m3l-b/docs/ROADMAP.md": DRIFTED }, issues: { "m3l-a": [{ number: 1, state: "open", type: "Feature" }], "m3l-b": [] } });
  const r = run(env, ["--check"]);
  assert.equal(r.status, 1, r.err);
  assert.match(r.out, /^m3l-b: now-unlinked: Secret plan \(line \d+\)$/m);
  assert.match(r.out, /^m3l-b: claim-undated: Secret claim/m);
  assert.doesNotMatch(r.out, /m3l-a:/);
  assert.match(r.out, /2 findings in 1 of 2 repositories/);
});

test("it falls back to either place the baseline looks, and a repository with no ROADMAP is a finding, not an error", () => {
  const env = setup({ served: { "m3l-a/docs/ROADMAP.md": CLEAN }, issues: { "m3l-a": [{ number: 1, state: "open", type: null }], "m3l-b": [] } });
  const r = run(env, ["--check"]);
  assert.equal(r.status, 1, r.err);
  assert.match(r.out, /^m3l-b: missing: ROADMAP/m);
  assert.doesNotMatch(r.out, /m3l-a:/);
});

test("without --check a finding is not a failure", () => {
  const env = setup({ served: { "m3l-a/ROADMAP.md": DRIFTED, "m3l-b/docs/ROADMAP.md": CLEAN }, issues: { "m3l-a": [], "m3l-b": [{ number: 1, state: "open", type: null }] } });
  assert.equal(run(env).status, 0);
});

test("--public prints and writes counts only", () => {
  const env = setup({ served: { "m3l-a/ROADMAP.md": CLEAN, "m3l-b/docs/ROADMAP.md": DRIFTED }, issues: { "m3l-a": [{ number: 1, state: "open", type: "Feature" }], "m3l-b": [] } });
  const r = run(env, ["--check", "--public"]);
  assert.equal(r.status, 1, r.err);
  for (const text of [r.out, r.file]) {
    assert.match(text, /^2 findings in 1 of 2 repositories/);
    for (const secret of ["m3l-a", "m3l-b", "Secret plan", "Secret claim", "line "]) assert.ok(!text.includes(secret), `${secret} is in: ${text}`);
  }
});

test("with nothing to report the findings file is empty, so the tracking issue is closed", () => {
  const env = setup({ served: { "m3l-a/ROADMAP.md": CLEAN, "m3l-b/docs/ROADMAP.md": CLEAN }, issues: { "m3l-a": [{ number: 1, state: "open", type: null }], "m3l-b": [{ number: 1, state: "open", type: null }] } });
  const r = run(env, ["--check", "--public"]);
  assert.equal(r.status, 0, r.err);
  assert.equal(r.file, "");
  assert.match(r.out, /no findings in 2 repositories/);
});

test("a failed read is exit 3, never a clean run, and names nothing in a workflow or with --public", () => {
  const env = setup({ served: { "m3l-a/ROADMAP.md": CLEAN }, issues: {} });
  writeFileSync(path.join(env.data, "FAIL"), "");
  const byHand = run(env, ["--check"]);
  assert.equal(byHand.status, 3);
  assert.match(byHand.err, /m3l-a/, "by hand the detail is there");
  for (const r of [run(env, ["--check", "--public"]), run(env, ["--check"], { ci: "true" })]) {
    assert.equal(r.status, 3);
    assert.doesNotMatch(r.err, /m3l-|monte3l|502|boom/, r.err);
    assert.equal(r.file, null, "no findings file is written for a run that could not read");
  }
});

test("in a workflow the run is counts only even without --public, in the output and in the findings file", () => {
  const env = setup({ served: { "m3l-a/ROADMAP.md": CLEAN, "m3l-b/docs/ROADMAP.md": DRIFTED }, issues: { "m3l-a": [{ number: 1, state: "open", type: "Feature" }], "m3l-b": [] } });
  const r = run(env, ["--check"], { ci: "true" });
  assert.equal(r.status, 1, r.err);
  for (const text of [r.out, r.file]) {
    assert.match(text, /^2 findings in 1 of 2 repositories/);
    for (const secret of ["m3l-a", "m3l-b", "Secret plan", "Secret claim", "line "]) assert.ok(!text.includes(secret), `${secret} is in: ${text}`);
  }
});

test("a usage error names the repository only by hand", () => {
  const env = setup({ served: {}, issues: {} });
  assert.match(run(env, ["--repos", "m3l-zzz"]).err, /m3l-zzz is not in blueprint\/projects\.json/);
  assert.match(run(env, ["--owner", "bad name"]).err, /bad name/);
  for (const [args, ci] of [[["--repos", "m3l-zzz", "--public"], ""], [["--repos", "m3l-zzz"], "true"], [["--owner", "bad name", "--public"], ""], [["--owner", "bad name"], "true"]]) {
    const r = run(env, args, { ci });
    assert.equal(r.status, 2);
    assert.doesNotMatch(r.err, /m3l-zzz|bad name/, r.err);
  }
});

test("a link between two registered repositories is judged by what was read in the other", () => {
  const env = setup({
    served: { "m3l-a/ROADMAP.md": roadmap({ Now: "- **Waits.** monte3l/m3l-b#7" }), "m3l-b/docs/ROADMAP.md": CLEAN },
    issues: { "m3l-a": [], "m3l-b": [{ number: 7, state: "closed", type: null }] },
  });
  assert.match(run(env, ["--check"]).out, /^m3l-a: link-closed: Waits/m);
  // With only m3l-a read, m3l-b's issue is unknown, so the link is not a finding.
  assert.equal(run(env, ["--check", "--repos", "m3l-a"]).status, 0);
});

test("usage errors are exit 2", () => {
  const env = setup({ served: {}, issues: {} });
  for (const args of [["--nope"], ["--repos"], ["--repos", "m3l-zzz"], ["--stale-days", "0"], ["--stale-days", "x"], ["--today", "soon"], ["--owner", "bad name"]]) {
    assert.equal(run(env, args).status, 2, args.join(" "));
  }
});

// ---- the workflow --------------------------------------------------------------------------------------------

test("freshness.yml runs the roadmap check with --public in every invocation, and publishes only what it wrote", () => {
  const workflow = readFileSync(path.join(root, ".github", "workflows", "freshness.yml"), "utf8");
  // Not the comments, and not the prose of an issue body (a `<<'TEXT'` heredoc), which says how to run it by hand.
  let inProse = false;
  const commands = workflow.split("\n").filter((line) => {
    if (inProse) {
      inProse = line.trim() !== "TEXT";
      return false;
    }
    inProse = /<<'?TEXT'?/.test(line);
    return !/^\s*#/.test(line);
  });
  const calls = commands.filter((line) => /node\s+bin\/roadmap-parity\.mjs/.test(line));
  assert.equal(calls.length, 1, "the roadmaps job runs the check once");
  assert.match(calls[0], /--public\b/);
  assert.match(calls[0], /--findings "\$RUNNER_TEMP\/roadmaps-findings\.txt"/);
  assert.match(workflow, /cat "\$RUNNER_TEMP\/roadmaps\.txt" >>"\$GITHUB_STEP_SUMMARY"/);
  assert.match(workflow, /counts only\. Which repository and which entry stay on your machine/);
});
