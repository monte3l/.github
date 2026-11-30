// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// `Node pin: active LTS` and `Node LTS lanes` of apply-repo-baseline.sh. Like baseline-pr-template-dist,
// this takes the real definitions out of the script and runs them under the script's own shell options,
// with a gh that serves `.node-version` from a folder, a stand-in workflows_text, and a fixed date.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

const root = path.join(import.meta.dirname, "..");
const lines = readFileSync(path.join(root, "bin", "apply-repo-baseline.sh"), "utf8").split("\n");

/** The text of `name() { ... }` as it is in the script. */
function definition(name) {
  const start = lines.findIndex((line) => line.startsWith(`${name}() {`));
  assert.ok(start >= 0, `${name}() is not in the script`);
  const end = lines.findIndex((line, i) => i > start && line === "}");
  return lines.slice(start, end + 1).join("\n");
}

const POLICY = {
  active: "26",
  maintenance: [
    { line: "24", eol: "2028-04-30" },
    { line: "22", eol: "2027-04-30" },
  ],
};

const LANES = `    steps:
      - uses: actions/setup-node@v7
        with:
          node-version: lts/-1
      - uses: actions/setup-node@v7
        with:
          node-version: "lts/-2" # Maintenance
`;

/**
 * @param {{ pin?: string | null, workflows?: string, today?: string, mode?: string, policy?: object }} o
 */
function run({ pin = "26\n", workflows = LANES, today = "2026-11-30", mode = "check", policy = POLICY } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "node-policy-"));
  if (pin !== null) writeFileSync(path.join(dir, ".node-version"), pin);
  writeFileSync(path.join(dir, "node.json"), JSON.stringify(policy));
  const program = `set -eEuo pipefail
trap 'exit 3' ERR
repo="monte3l/x" mode=${mode} ok=0 drift=0 skipped=0
here=${JSON.stringify(dir)}
workflows_text="$WORKFLOWS_TEXT"
export BASELINE_TODAY=${JSON.stringify(today)}
gh() {
  local target=${JSON.stringify(dir)}/"\${2#repos/*/contents/}"
  [[ -f "$target" ]] || return 1
  base64 <"$target"
}
${definition("file_content")}
${definition("skip")}
${definition("check_node_policy")}
check_node_policy
echo "counts ok=$ok drift=$drift skipped=$skipped"
`;
  const r = spawnSync("bash", ["-c", program], { encoding: "utf8", env: { ...process.env, WORKFLOWS_TEXT: workflows } });
  return { status: r.status, out: r.stdout, err: r.stderr };
}

test("the Active LTS pin and a lane per Maintenance line is clean", () => {
  const { status, out, err } = run();
  assert.equal(status, 0, err);
  assert.match(out, /OK     Node pin: active LTS \(26\)\n/);
  assert.match(out, /OK     Node LTS lanes \(2 Maintenance lines\)\n/);
  assert.match(out, /counts ok=2 drift=0 skipped=0/);
});

test("a pin on another line is drift, a full version or a v prefix still reads as its major", () => {
  const old = run({ pin: "24\n" });
  assert.equal(old.status, 0, old.err);
  assert.match(old.out, /DRIFT  Node pin: active LTS: \.node-version is 24, the Active LTS is 26\n/);
  for (const pin of ["26.1.0\n", "v26\n", "  26  \n"]) {
    assert.match(run({ pin }).out, /OK     Node pin: active LTS \(26\)\n/, JSON.stringify(pin));
  }
});

test("a missing lane is drift and names it, with the line it covers", () => {
  const only1 = run({ workflows: "        with:\n          node-version: lts/-1\n" });
  assert.match(only1.out, /DRIFT  Node LTS lanes: no workflow has a lane for lts\/-2 \(Node 22\)\n/);
  const none = run({ workflows: "        with:\n          node-version-file: .node-version\n" });
  assert.match(none.out, /lane for lts\/-1 \(Node 24\), lts\/-2 \(Node 22\)\n/);
  assert.match(none.out, /counts ok=1 drift=1/);
});

test("a lane that mentions the alias only in a comment does not count", () => {
  const { out } = run({ workflows: "# node-version: lts/-1\n# node-version: lts/-2\n" });
  assert.match(out, /DRIFT  Node LTS lanes/);
});

test("a line past its end of life is no longer required, and the next one moves up", () => {
  const after22 = run({ today: "2027-05-01", workflows: "        with:\n          node-version: lts/-1\n" });
  assert.match(after22.out, /OK     Node LTS lanes \(1 Maintenance lines\)\n/);
  assert.match(after22.out, /counts ok=2 drift=0/);
  const lastDay = run({ today: "2027-04-30", workflows: "        with:\n          node-version: lts/-1\n" });
  assert.match(lastDay.out, /lane for lts\/-2 \(Node 22\)/, "the end-of-life day itself still needs the lane");
  const after24 = run({ today: "2028-05-01", workflows: "" });
  assert.match(after24.out, /OK     Node LTS lanes \(0 Maintenance lines\)\n/);
});

test("no .node-version skips both items, and apply mode prints the hint", () => {
  const skipped = run({ pin: null });
  assert.equal(skipped.status, 0, skipped.err);
  assert.match(skipped.out, /SKIP   Node pin: active LTS \(no \.node-version\)\n/);
  assert.match(skipped.out, /SKIP   Node LTS lanes \(no \.node-version\)\n/);
  assert.match(skipped.out, /counts ok=0 drift=0 skipped=2/);
  const apply = run({ pin: "24\n", workflows: "", mode: "dry-run" });
  assert.match(apply.out, /needs a commit in monte3l\/x: set \.node-version to 26/);
  assert.match(apply.out, /needs a commit in monte3l\/x: add one separate job per line/);
});

test("the original `Node pin` item is still printed on its own", () => {
  // printsInline accepts a label that ends at a colon, so `Node pin: active LTS` would also satisfy the
  // parity check for `Node pin`. Pin the original lines here so deleting that item cannot pass unnoticed.
  const script = lines.join("\n");
  assert.ok(script.includes("'DRIFT  Node pin: a workflow hardcodes a node-version number\\n'"));
  assert.ok(script.includes("'OK     Node pin: no hardcoded node-version\\n'"));
});
