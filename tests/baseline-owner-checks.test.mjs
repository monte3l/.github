// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// The owner-only settings (tracker: M3L-119): secrets, App installations, code scanning default setup and
// organization policy. A repository admin cannot judge them, so the baseline prints a CHECK line for each,
// with how an owner checks it. A CHECK line is never drift, never applied, and never changes the exit code.
// This runs the real owner_check and the real end of the script under the script's own shell options.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { parseBaselineScript } from "../bin/lib/baseline-items.mjs";

const root = path.join(import.meta.dirname, "..");
const script = readFileSync(path.join(root, "bin", "apply-repo-baseline.sh"), "utf8");
const lines = script.split("\n");

function definition(name) {
  const start = lines.findIndex((line) => line.startsWith(`${name}() {`));
  assert.ok(start >= 0, `${name}() is not in the script`);
  const end = lines.findIndex((line, i) => i > start && line === "}");
  return lines.slice(start, end + 1).join("\n");
}

// From the owner-only section to the end: the CHECK lines, the summary and the exit.
const tailStart = lines.findIndex((line) => line.startsWith("# --- owner-only settings"));
const tail = lines.slice(tailStart).join("\n");

/** Runs the tail with the counts an earlier part of the script left, and a gh that records any call. */
function run({ mode = "check", drift = 0 } = {}) {
  const program = `set -eEuo pipefail
trap 'exit 3' ERR
repo=monte3l/x mode=${mode} ok=3 drift=${drift} skipped=1 owner_checks=0
gh() { echo "GH CALLED: $*"; return 1; }
${definition("owner_check")}
${tail}
`;
  const result = spawnSync("bash", ["-c", program], { encoding: "utf8" });
  return { status: result.status, out: result.stdout, err: result.stderr };
}

const LABELS = ["owner: secrets", "owner: App installations", "owner: code scanning default setup", "owner: organization policy"];

test("the script has the owner-only section", () => {
  assert.ok(tailStart >= 0, "no '# --- owner-only settings' section");
  assert.deepEqual(parseBaselineScript(script).ownerCheck, LABELS);
});

test("each owner-only setting prints one CHECK line that says it is for the owner", () => {
  const { status, out, err } = run();
  assert.equal(status, 0, err);
  for (const label of LABELS) {
    const line = out.split("\n").find((l) => l.startsWith(`CHECK  ${label} (check by owner: `));
    assert.ok(line, `no CHECK line for ${label}:\n${out}`);
  }
  assert.match(out, /3 ok, 0 drift, 1 skipped, 4 to check by owner \(check mode\)/);
});

test("a CHECK line is not drift: a clean run still exits 0, and drift elsewhere still exits 1", () => {
  assert.equal(run().status, 0);
  assert.equal(run({ drift: 2 }).status, 1);
});

test("nothing is applied: --apply and --dry-run make no call and exit 0", () => {
  for (const mode of ["apply", "dry-run"]) {
    const { status, out, err } = run({ mode, drift: 1 });
    assert.equal(status, 0, err);
    assert.doesNotMatch(out, /GH CALLED/);
    assert.equal(out.split("\n").filter((l) => l.startsWith("CHECK  ")).length, 4);
  }
});

test("a CHECK line never reads as an OK, DRIFT or SKIP line to org-audit", () => {
  const { out } = run();
  const checks = out.split("\n").filter((l) => l.includes("check by owner"));
  for (const line of checks) assert.doesNotMatch(line, /^(OK|DRIFT|SKIP)  /);
});
