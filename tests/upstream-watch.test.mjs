// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// bin/upstream-watch.sh against a stub gh (tracker: M3L-121). A Scorecard check can score differently under
// the same name and risk level, which the check fingerprint cannot see, so the Scorecard releases are watched
// too, and a new release links to its release page: the notes list the "Score changes" there.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

const root = path.join(import.meta.dirname, "..");
const script = path.join(root, "bin", "upstream-watch.sh");

/** Runs the watcher on SOURCES with a gh that answers VALUE for `releases/latest` and for the newest commit on `registry.yaml`. */
function run(sources, value, ...args) {
  const dir = mkdtempSync(path.join(tmpdir(), "upstream-watch-"));
  const gh = path.join(dir, "gh");
  writeFileSync(
    gh,
    `#!/usr/bin/env bash
case "$*" in
  *releases/latest*) echo "${value}" ;;
  *"commits?path=registry.yaml&per_page=1"*) echo "${value}" ;;
  *) echo "unexpected gh call: $*" >&2; exit 1 ;;
esac
`,
  );
  chmodSync(gh, 0o755);
  const file = path.join(dir, "upstream.json");
  writeFileSync(file, JSON.stringify(sources, null, 2));
  const result = spawnSync("bash", [script, ...args, file], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, TMPDIR: dir },
  });
  return { status: result.status, out: result.stdout, err: result.stderr, file };
}

const release = { name: "OpenSSF Scorecard releases", kind: "latest-release", repo: "ossf/scorecard", reviewed: "v5.6.0", affects: "x" };

test("the Scorecard releases are watched beside the check fingerprint", () => {
  const sources = JSON.parse(readFileSync(path.join(root, "blueprint", "upstream.json"), "utf8"));
  const kinds = sources.filter((s) => s.repo === "ossf/scorecard").map((s) => s.kind);
  assert.deepEqual(kinds.sort(), ["latest-release", "scorecard-checks"]);
});

test("the reviewed release is OK and exits 0", () => {
  const { status, out, err } = run([release], "v5.6.0");
  assert.equal(status, 0, err);
  assert.match(out, /^OK {6}OpenSSF Scorecard releases: v5\.6\.0$/m);
});

test("a new release is a change that links to its release notes, not to a code diff", () => {
  const { status, out } = run([release], "v5.7.0");
  assert.equal(status, 1);
  assert.match(
    out,
    /^CHANGED OpenSSF Scorecard releases: v5\.6\.0 -> v5\.7\.0 \(https:\/\/github\.com\/ossf\/scorecard\/releases\/tag\/v5\.7\.0\)$/m,
  );
  assert.doesNotMatch(out, /\/compare\//);
});

test("--accept records the new release as reviewed", () => {
  const { status, out, err, file } = run([release], "v5.7.0", "--accept", "OpenSSF Scorecard releases");
  assert.equal(status, 0, err);
  assert.match(out, /^ACCEPT {2}OpenSSF Scorecard releases: v5\.7\.0$/m);
  assert.equal(JSON.parse(readFileSync(file, "utf8"))[0].reviewed, "v5.7.0");
});

test("the cookbook registry is watched by its newest commit (tracker: M3L-408)", () => {
  const sources = JSON.parse(readFileSync(path.join(root, "blueprint", "upstream.json"), "utf8"));
  const cookbooks = sources.filter((s) => s.repo === "anthropics/claude-cookbooks");
  assert.deepEqual(cookbooks.map((s) => [s.kind, s.path]), [["last-commit", "registry.yaml"]]);

  const [source] = cookbooks;
  const same = run([source], source.reviewed);
  assert.equal(same.status, 0, same.err);
  assert.ok(same.out.includes(`OK      ${source.name}: ${source.reviewed}`), same.out);

  const newer = "0123456789abcdef0123456789abcdef01234567";
  const moved = run([source], newer);
  assert.equal(moved.status, 1);
  assert.ok(moved.out.includes(`/anthropics/claude-cookbooks/compare/${source.reviewed}...${newer})`), moved.out);
});

test("--help prints the whole header and nothing after it", () => {
  const { stdout, status } = spawnSync("bash", [script, "--help"], { encoding: "utf8" });
  assert.equal(status, 0);
  assert.match(stdout, /^Reports upstream sources/);
  assert.match(stdout, /3 a call failed\.\n$/);
});
