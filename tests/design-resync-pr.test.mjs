// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// The pull request that bin/design-resync-pr.sh opens in a consumer repository tells a person what to check before
// merging. It once named the docs kit gate after the repositories had stopped running it, and nothing noticed. The
// script runs here for real against a stub `gh` that records the body.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

const script = path.join(import.meta.dirname, "..", "bin", "design-resync-pr.sh");

const git = (cwd, ...args) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8" });

const STUB = `#!/usr/bin/env bash
case "$*" in
  "api repos/"*"/git/ref/heads/"*) printf '%s\\n' "$STUB_BASE_SHA" ;;
  "api -X "*) ;;
  "api graphql"*) cat >/dev/null; echo '{"data":{"createCommitOnBranch":{"commit":{"oid":"abc"}}}}' ;;
  "api repos/"*) echo main ;;
  "pr list"*"--head"*) echo 0 ;;
  "pr list"*"--author"*) ;;
  "pr create"*)
    while [[ $# -gt 0 ]]; do
      if [[ "$1" == --body ]]; then printf '%s' "$2" >"$STUB_BODY"; fi
      shift
    done
    echo "https://github.com/monte3l/m3l-example/pull/7" ;;
  *) echo "unexpected: $*" >&2; exit 1 ;;
esac
`;

test("the pull request body names the checks a repository runs now, not the retired docs kit gate", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "design-resync-"));
  git(dir, "init", "-q");
  mkdirSync(path.join(dir, "design"));
  writeFileSync(path.join(dir, "design", "README.md"), "v1.0.0\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "base");
  writeFileSync(path.join(dir, "design", "README.md"), "v1.1.0\n");

  const bin = mkdtempSync(path.join(tmpdir(), "stub-gh-"));
  writeFileSync(path.join(bin, "gh"), STUB);
  chmodSync(path.join(bin, "gh"), 0o755);
  const bodyFile = path.join(bin, "body.md");
  const run = spawnSync("bash", [script, "monte3l/m3l-example", "v1.1.0", dir], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      GH_TOKEN: "stub",
      DRY_RUN: "",
      NOTES_FILE: "",
      STUB_BASE_SHA: git(dir, "rev-parse", "HEAD").trim(),
      STUB_BODY: bodyFile,
    },
  });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /opened https:\/\/github\.com\/monte3l\/m3l-example\/pull\/7/);

  const body = readFileSync(bodyFile, "utf8");
  assert.match(body, /m3l-design \*\*v1\.1\.0\*\*/);
  assert.match(body, /`check\.mjs`/);
  assert.match(body, /`reuse lint`/);
  assert.doesNotMatch(body, /docs[ -]kit|build\.mjs/);
});
