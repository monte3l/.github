// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// `bin/bootstrap-render.mjs --scan DIR`: what bin/new-repo.sh --apply reads to decide whether a person has finished
// the documents. It is read-only, so it is run against a folder this test makes and fills.
// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

const script = path.resolve(import.meta.dirname, "../bin/bootstrap-render.mjs");
const dir = mkdtempSync(path.join(tmpdir(), "scan-test-"));
after(() => rmSync(dir, { recursive: true, force: true }));

const node = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
const scan = (...extra) => {
  const result = node("m3l-plugins", "--scan", dir, "--kind", "simple", ...extra);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
};
const GATED = [".claude/CLAUDE.md", "README.md", "ROADMAP.md", "SECURITY.md", "docs/design.md"];

describe("bootstrap-render --scan", () => {
  it("reports every gated document of a folder that was just prepared, and writes nothing", () => {
    const made = node("m3l-plugins", "--out", dir, "--kind", "simple");
    assert.equal(made.status, 0, made.stderr);
    const report = scan();
    assert.deepEqual(report.gated.sort(), GATED);
    assert.deepEqual(report.blocking.map((entry) => entry.to).sort(), GATED);
    assert.deepEqual(report.missing, []);
    assert.ok(report.blocking.every((entry) => entry.found.length > 0 && entry.found.every((text) => !text.includes("\n"))), "each leftover is cut to one line");
    assert.equal(report.syncEntry, '"m3l-plugins": { "flags": [] }');
  });

  it("reads the folder as it is now: a finished document drops out, an unfinished one stays", () => {
    writeFileSync(path.join(dir, "README.md"), "# m3l-plugins\n\nDone.\n");
    writeFileSync(path.join(dir, "docs/design.md"), "# design\n\nDone.\n");
    const report = scan();
    assert.deepEqual(report.blocking.map((entry) => entry.to).sort(), [".claude/CLAUDE.md", "ROADMAP.md", "SECURITY.md"]);
  });

  it("does not count braces in the owner's own code", () => {
    writeFileSync(path.join(dir, "ROADMAP.md"), "---\nreviewed: 2026-11-30\n---\n\n```json\n{ \"a\": 1 }\n```\n\nSee `{x y}`.\n");
    writeFileSync(path.join(dir, ".claude/CLAUDE.md"), "# CLAUDE.md\n\nDone.\n");
    writeFileSync(path.join(dir, "SECURITY.md"), "# Security Policy\n\nDone.\n");
    assert.deepEqual(scan().blocking, []);
  });

  it("lists a starter that is not gated but still holds a placeholder, without blocking on it", () => {
    // Only the release starters of a library hold one that is not gated, so render a library into a second folder.
    const other = mkdtempSync(path.join(tmpdir(), "scan-test-lib-"));
    try {
      assert.equal(node("m3l-plugins", "--out", other, "--kind", "library").status, 0);
      for (const file of GATED) writeFileSync(path.join(other, file), file.endsWith("ROADMAP.md") ? "---\nreviewed: 2026-11-30\n---\n\n# Roadmap\n" : "Done.\n");
      const result = node("m3l-plugins", "--scan", other, "--kind", "library");
      const report = JSON.parse(result.stdout);
      assert.ok(report.unfilled.some((entry) => entry.to === "release-please-config.json"), "a library release config still has its placeholders");
      assert.ok(report.unfilled.every((entry) => !GATED.includes(entry.to)), "and none of them is gated");
      assert.deepEqual(report.blocking, []);
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
  });

  it("calls a deleted gated document blocking and missing", () => {
    rmSync(path.join(dir, "docs/design.md"));
    const report = scan();
    assert.deepEqual(report.blocking, [{ to: "docs/design.md", found: ["the file is missing"] }]);
    assert.deepEqual(report.missing, ["docs/design.md"]);
  });

  it("calls a file the options render but the folder lacks missing: what other options look like", () => {
    writeFileSync(path.join(dir, "docs/design.md"), "# design\n");
    assert.deepEqual(scan().missing, []);
    assert.ok(scan("--claude").missing.includes(".github/workflows/claude.yml"));
  });

  it("refuses a bad call: no mode, both modes, an unknown kind, an unknown project", () => {
    assert.equal(node("m3l-plugins").status, 2);
    assert.equal(node("m3l-plugins", "--out", dir, "--scan", dir).status, 2);
    assert.equal(node("m3l-plugins", "--scan", dir, "--kind", "bogus").status, 2);
    assert.equal(node("not-a-project", "--scan", dir).status, 2);
    assert.equal(node("m3l-plugins", "--scaffold", "--out", dir).status, 2, "--scaffold is gone");
  });

  it("exits 3 when a file cannot be read: a directory where a document should be", () => {
    rmSync(path.join(dir, "README.md"));
    const made = spawnSync("mkdir", [path.join(dir, "README.md")]);
    assert.equal(made.status, 0);
    const result = node("m3l-plugins", "--scan", dir, "--kind", "simple");
    assert.equal(result.status, 3, result.stdout);
    assert.match(result.stderr, /could not read/);
    assert.ok(readFileSync(path.join(dir, "ROADMAP.md"), "utf8").length > 0, "and it changed nothing");
  });
});
