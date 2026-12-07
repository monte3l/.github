// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// bin/org-audit.sh against a stub baseline. A repository whose baseline printed no OK, DRIFT or SKIP line
// was checked by nothing, so it must be "could not be checked" (exit 3), never a clean repository.
// tracker: M3L-128
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";
import { test } from "node:test";

const root = path.join(import.meta.dirname, "..");

/**
 * Runs a copy of org-audit.sh next to a stub apply-repo-baseline.sh that answers per repository.
 * @param {Record<string, { out?: string, err?: string, code?: number }>} answers repository name to stub output
 * @param {string[]} [extra] more arguments
 */
function audit(answers, extra = []) {
  const dir = mkdtempSync(path.join(tmpdir(), "org-audit-"));
  const bin = path.join(dir, "bin");
  const fake = path.join(dir, "path");
  const data = path.join(dir, "data");
  mkdirSync(bin);
  mkdirSync(fake);
  mkdirSync(data);
  copyFileSync(path.join(root, "bin", "org-audit.sh"), path.join(bin, "org-audit.sh"));
  for (const [name, a] of Object.entries(answers)) {
    writeFileSync(path.join(data, `${name}.out`), a.out ?? "");
    writeFileSync(path.join(data, `${name}.err`), a.err ?? "");
    writeFileSync(path.join(data, `${name}.code`), String(a.code ?? 0));
  }
  const stub = `#!/usr/bin/env bash
name="\${1#*/}"
cat ${JSON.stringify(data)}/"$name.out"
cat ${JSON.stringify(data)}/"$name.err" >&2
exit "$(cat ${JSON.stringify(data)}/"$name.code")"
`;
  writeFileSync(path.join(bin, "apply-repo-baseline.sh"), stub);
  chmodSync(path.join(bin, "apply-repo-baseline.sh"), 0o755);
  // --repos means no API call, but the script still asks for gh and jq.
  for (const tool of ["gh", "jq"]) {
    writeFileSync(path.join(fake, tool), "#!/usr/bin/env bash\nexit 99\n");
    chmodSync(path.join(fake, tool), 0o755);
  }
  const r = spawnSync("bash", [path.join(bin, "org-audit.sh"), "--repos", Object.keys(answers).join(","), ...extra], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${fake}:${process.env.PATH}` },
  });
  return { status: r.status, out: r.stdout, err: r.stderr };
}

const CLEAN = { out: "OK     merge settings\nSKIP   rulesets: free plan\n" };

test("a repository with OK lines is checked and clean", () => {
  const r = audit({ alpha: CLEAN });
  assert.equal(r.status, 0, r.out + r.err);
  assert.match(r.out, /\| alpha \| 1 \| 0 \| 1 \|/);
  assert.match(r.out, /No drift\./);
});

test("a baseline that exits 0 and prints nothing is could not be checked", () => {
  const r = audit({ alpha: CLEAN, beta: {} });
  assert.equal(r.status, 3, r.out + r.err);
  assert.match(r.out, /\| beta \| - \| - \| - \|/);
  assert.match(r.out, /### Repositories that could not be checked/);
  assert.match(r.out, /\| beta \| the baseline exited with code 0 and printed no OK, DRIFT or SKIP line \|/);
  assert.doesNotMatch(r.out, /No drift\./);
});

test("an empty baseline that exits 1 is could not be checked, with its last stderr line", () => {
  const r = audit({ beta: { code: 1, err: "first\nsomething went wrong\n\n" } });
  assert.equal(r.status, 3, r.out + r.err);
  assert.match(r.out, /\| beta \| something went wrong \|/);
});

test("could not be checked takes precedence over drift", () => {
  const r = audit({ alpha: { out: "DRIFT  merge settings\n", code: 1 }, beta: {} });
  assert.equal(r.status, 3, r.out + r.err);
  assert.match(r.out, /### Drifted items/);
});

test("--public counts an empty baseline as could not be checked and names no repository", () => {
  const findings = path.join(mkdtempSync(path.join(tmpdir(), "org-audit-f-")), "findings.md");
  const r = audit({ alpha: CLEAN, betarepo: {} }, ["--public", "--findings", findings]);
  assert.equal(r.status, 3, r.out + r.err);
  assert.match(r.out, /\*\*1\*\* of 2 repositories could not be checked\./);
  assert.doesNotMatch(r.out, /No drift\./);
  for (const text of [r.out, r.err, readFileSync(findings, "utf8")]) {
    assert.doesNotMatch(text, /alpha|betarepo/);
  }
});
