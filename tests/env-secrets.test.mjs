// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// bin/env-secrets.sh against a stub gh on PATH. The stub logs every call's arguments, keeps what
// `gh secret set` received on standard input, and answers the environment and secret reads from files.
// The point of the tests: the value reaches gh on standard input only, a refused write is named and
// fails the run, and a repository without the environment is skipped on a 404 but not on any other error.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

const root = path.join(import.meta.dirname, "..");
const script = path.join(root, "bin", "env-secrets.sh");
const VALUE = "s3cret-value-DO-NOT-LEAK";
const FRESH = "2026-11-27T10:00:00Z";
const OLD = "2026-11-01T10:00:00Z";
const both = (ts) => [`JANITOR_APP_CLIENT_ID ${ts}`, `JANITOR_APP_PRIVATE_KEY ${ts}`];

const STUB = `#!/usr/bin/env bash
D="$GH_STUB_DIR"
echo "gh $*" >> "$D/calls.log"
case "$1 $2" in
  "api --paginate") cat "$D/repos.txt" ;;
  "secret set")
    r="\${@: -1}"; r="\${r#monte3l/}"
    cat > "$D/stdin.$r.$3"
    ! grep -qx "$r" "$D/fail.txt" ;;
  "api repos/monte3l/"*)
    IFS=/ read -r _ _ r _ env rest <<<"$2"
    if [[ -f "$D/broken-$r" ]]; then echo "gh: Forbidden (HTTP 403)" >&2; exit 1; fi
    if [[ -z "$rest" ]]; then
      grep -qx "$r" "$D/env-$env.txt" || { echo "gh: Not Found (HTTP 404)" >&2; exit 1; }
      case "$*" in *--jq*) [[ -f "$D/open-$r" ]] && echo false || echo true ;; esac
    elif [[ "$rest" == deployment-branch-policies ]]; then
      if [[ -f "$D/extra-$r" ]]; then echo branch:main,branch:dev; elif [[ -f "$D/tag-$r" ]]; then echo tag:main; else echo branch:main; fi
    else
      cat "$D/secrets-$r-$env.txt" 2>/dev/null || true
    fi ;;
  *) echo "unexpected gh call: $*" >&2; exit 9 ;;
esac
`;

/** @param {{ repos?: string[], envs?: Record<string, string[]>, fail?: string[], secrets?: Record<string, string[]>, broken?: string[], open?: string[], extra?: string[], tag?: string[] }} world
 *  open: repositories whose environment is not custom-branch-policy; extra: repositories with a second branch policy. */
function setup(world = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "env-secrets-"));
  const bin = path.join(dir, "bin");
  mkdirSync(bin);
  writeFileSync(path.join(bin, "gh"), STUB);
  chmodSync(path.join(bin, "gh"), 0o755);
  writeFileSync(path.join(dir, "repos.txt"), (world.repos ?? ["alpha", "beta", "gamma"]).join("\n") + "\n");
  for (const [env, repos] of Object.entries(world.envs ?? { "env-janitor": ["alpha", "beta"], "docs-cloudflare": ["alpha"] })) {
    writeFileSync(path.join(dir, `env-${env}.txt`), repos.join("\n") + "\n");
  }
  writeFileSync(path.join(dir, "fail.txt"), (world.fail ?? []).join("\n") + "\n");
  for (const [key, rows] of Object.entries(world.secrets ?? {})) {
    writeFileSync(path.join(dir, `secrets-${key}.txt`), rows.join("\n") + "\n");
  }
  for (const r of world.broken ?? []) writeFileSync(path.join(dir, `broken-${r}`), "");
  for (const r of world.open ?? []) writeFileSync(path.join(dir, `open-${r}`), "");
  for (const r of world.extra ?? []) writeFileSync(path.join(dir, `extra-${r}`), "");
  for (const r of world.tag ?? []) writeFileSync(path.join(dir, `tag-${r}`), "");
  return { dir, bin };
}

function run(world, args, input = "") {
  const { dir, bin } = setup(world);
  const r = spawnSync("bash", [script, ...args], {
    encoding: "utf8",
    input,
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, GH_STUB_DIR: dir },
  });
  const log = existsSync(path.join(dir, "calls.log")) ? readFileSync(path.join(dir, "calls.log"), "utf8") : "";
  return { status: r.status, out: r.stdout, err: r.stderr, log, dir };
}

test("set writes the value to the environment of every repository that has it, on standard input", () => {
  const r = run({}, ["set", "JANITOR_APP_PRIVATE_KEY"], VALUE);
  assert.equal(r.status, 0, r.err);
  assert.match(r.out, /OK     alpha: JANITOR_APP_PRIVATE_KEY set in env-janitor/);
  assert.match(r.out, /OK     beta: JANITOR_APP_PRIVATE_KEY set in env-janitor/);
  assert.doesNotMatch(r.out, /gamma/, "a repository without the environment is skipped");
  assert.equal(readFileSync(path.join(r.dir, "stdin.alpha.JANITOR_APP_PRIVATE_KEY"), "utf8"), VALUE);
  assert.match(r.log, /gh secret set JANITOR_APP_PRIVATE_KEY --env env-janitor --repo monte3l\/alpha/);
});

test("the value is never in an argument, the output or the error stream", () => {
  const r = run({}, ["set", "CLOUDFLARE_API_TOKEN"], VALUE);
  assert.equal(r.status, 0, r.err);
  for (const text of [r.log, r.out, r.err]) assert.ok(!text.includes(VALUE), "the value leaked");
});

test("set maps the name to its environment from blueprint/env-secrets.json", () => {
  const r = run({}, ["set", "CLOUDFLARE_ACCOUNT_ID"], "acct");
  assert.match(r.log, /--env docs-cloudflare --repo monte3l\/alpha/);
  assert.doesNotMatch(r.log, /secret set .*monte3l\/beta/, "beta has no docs-cloudflare environment");
});

test("--repo writes one repository only, and does not list the organization", () => {
  const r = run({}, ["set", "JANITOR_APP_CLIENT_ID", "--repo", "beta"], "id");
  assert.equal(r.status, 0, r.err);
  assert.doesNotMatch(r.log, /orgs\/monte3l\/repos/);
  assert.match(r.log, /--repo monte3l\/beta/);
  assert.doesNotMatch(r.log, /secret set .*monte3l\/alpha/);
});

const WORLD3 = { repos: ["alpha", "beta", "gamma"], envs: { "env-janitor": ["alpha", "beta", "gamma"], "docs-cloudflare": ["alpha"] } };

test("--repo takes a comma-separated list: every named repository, no others, no organization listing", () => {
  const r = run(WORLD3, ["set", "JANITOR_APP_PRIVATE_KEY", "--repo", "alpha,gamma"], VALUE);
  assert.equal(r.status, 0, r.err);
  assert.match(r.out, /OK     alpha: JANITOR_APP_PRIVATE_KEY set in env-janitor/);
  assert.match(r.out, /OK     gamma: JANITOR_APP_PRIVATE_KEY set in env-janitor/);
  assert.match(r.out, /2 set, 0 failed/);
  assert.doesNotMatch(r.log, /secret set .*monte3l\/beta/);
  assert.doesNotMatch(r.log, /orgs\/monte3l\/repos/);
  assert.equal(readFileSync(path.join(r.dir, "stdin.gamma.JANITOR_APP_PRIVATE_KEY"), "utf8"), VALUE);
});

test("--repo may be repeated, and a repository named twice is written once", () => {
  const r = run(WORLD3, ["set", "JANITOR_APP_CLIENT_ID", "--repo", "alpha", "--repo", "beta,alpha"], "id");
  assert.equal(r.status, 0, r.err);
  assert.match(r.out, /2 set, 0 failed/);
  assert.equal(r.log.split("\n").filter((l) => /^gh secret set .*monte3l\/alpha/.test(l)).length, 1);
  assert.doesNotMatch(r.log, /secret set .*monte3l\/gamma/);
});

test("--all is the same as no option: every repository that has the environment", () => {
  const r = run(WORLD3, ["set", "JANITOR_APP_CLIENT_ID", "--all"], "id");
  assert.equal(r.status, 0, r.err);
  assert.match(r.out, /3 set, 0 failed/);
  assert.match(r.log, /orgs\/monte3l\/repos/);
});

test("a named repository without the environment fails the run, is never written, and the others still are", () => {
  const r = run({ envs: { "env-janitor": ["alpha", "beta"], "docs-cloudflare": [] } }, ["set", "JANITOR_APP_CLIENT_ID", "--repo", "alpha,gamma,beta"], "id");
  assert.equal(r.status, 1);
  assert.match(r.out, /FAIL   gamma: has no env-janitor environment, so JANITOR_APP_CLIENT_ID was not written/);
  assert.match(r.out, /OK     alpha/);
  assert.match(r.out, /OK     beta/);
  assert.match(r.out, /2 set, 1 failed/);
  assert.doesNotMatch(r.log, /secret set .*monte3l\/gamma/);
});

test("one refused or open repository in a named list does not stop the rest", () => {
  const r = run({ ...WORLD3, open: ["beta"] }, ["set", "JANITOR_APP_CLIENT_ID", "--repo", "alpha,beta,gamma"], "id");
  assert.equal(r.status, 1);
  assert.match(r.out, /FAIL   beta: env-janitor is not limited to main/);
  assert.match(r.out, /2 set, 1 failed/);
  assert.doesNotMatch(r.log, /secret set .*monte3l\/beta/);
});

test("--repo and --all together, and --all or --repo with check, are usage errors raised before any call", () => {
  for (const args of [
    ["set", "JANITOR_APP_CLIENT_ID", "--all", "--repo", "alpha"],
    ["check", "--all"],
    ["check", "--repo", "alpha,beta"],
  ]) {
    const r = run(WORLD3, args, "id");
    assert.equal(r.status, 2, args.join(" "));
    assert.equal(r.log, "", "no gh call before a usage error");
  }
});

test("a repository name that is not one is refused before any call", () => {
  for (const bad of ["alpha,,beta", ",", "a b", "../x", "alpha/beta", "."]) {
    const r = run(WORLD3, ["set", "JANITOR_APP_CLIENT_ID", "--repo", bad], "id");
    assert.equal(r.status, 2, JSON.stringify(bad));
    assert.match(r.err, /not a repository name/);
    assert.equal(r.log, "", "no gh call before a usage error");
  }
});

const CENTRAL = {
  "template-sync": [".github"],
  "bestpractices-sync": [".github"],
  "org-audit": [".github"],
  "waiting-deployments": [".github"],
};
const CENTRAL_WORLD = { repos: ["alpha", ".github", "m3l-groundwork"], envs: { "env-janitor": ["alpha"], "docs-cloudflare": [], ...CENTRAL } };
const sync = (ts) => [`SYNC_APP_CLIENT_ID ${ts}`, `SYNC_APP_PRIVATE_KEY ${ts}`];
const audit = (ts) => [`AUDIT_APP_CLIENT_ID ${ts}`, `AUDIT_APP_PRIVATE_KEY ${ts}`];
const waiting = (ts) => [`WAITING_DEPLOYMENTS_APP_CLIENT_ID ${ts}`, `WAITING_DEPLOYMENTS_APP_PRIVATE_KEY ${ts}`, `SLACK_WEBHOOK_URL ${ts}`];
const release = (ts) => [`RELEASE_APP_CLIENT_ID ${ts}`, `RELEASE_APP_PRIVATE_KEY ${ts}`];

test("a scoped App secret goes to every environment that lists it, in its repository only, without listing the organization", () => {
  const r = run(CENTRAL_WORLD, ["set", "SYNC_APP_PRIVATE_KEY"], VALUE);
  assert.equal(r.status, 0, r.err);
  assert.match(r.out, /OK     \.github: SYNC_APP_PRIVATE_KEY set in bestpractices-sync/);
  assert.match(r.out, /OK     \.github: SYNC_APP_PRIVATE_KEY set in template-sync/);
  assert.match(r.out, /2 set, 0 failed/);
  assert.doesNotMatch(r.log, /org-audit/, "the audit environment does not hold the sync key");
  assert.doesNotMatch(r.log, /secret set .*monte3l\/alpha/);
  assert.doesNotMatch(r.log, /orgs\/monte3l\/repos/);
  for (const text of [r.log, r.out, r.err]) assert.ok(!text.includes(VALUE), "the value leaked");
});

test("the audit App secret goes to the audit environment alone", () => {
  const r = run(CENTRAL_WORLD, ["set", "AUDIT_APP_CLIENT_ID"], "id");
  assert.equal(r.status, 0, r.err);
  assert.match(r.out, /1 set, 0 failed/);
  assert.match(r.log, /--env org-audit --repo monte3l\/\.github/);
  assert.doesNotMatch(r.log, /template-sync|bestpractices-sync/);
});

test("a scoped secret accepts its repository by name and refuses any other before any call", () => {
  assert.equal(run(CENTRAL_WORLD, ["set", "SYNC_APP_CLIENT_ID", "--repo", ".github"], "id").status, 0);
  for (const args of [["--repo", "alpha"], ["--repo", ".github,alpha"]]) {
    const r = run(CENTRAL_WORLD, ["set", "SYNC_APP_CLIENT_ID", ...args], "id");
    assert.equal(r.status, 2);
    assert.match(r.err, /SYNC_APP_CLIENT_ID is a secret of \.github only, not of alpha/);
    assert.equal(r.log, "", "no gh call before a usage error");
  }
});

test("a scoped environment that does not exist fails the run, and the other one is still written", () => {
  const world = { ...CENTRAL_WORLD, envs: { ...CENTRAL_WORLD.envs, "template-sync": [] } };
  const r = run(world, ["set", "SYNC_APP_PRIVATE_KEY"], VALUE);
  assert.equal(r.status, 1);
  assert.match(r.out, /FAIL   \.github: has no template-sync environment, so SYNC_APP_PRIVATE_KEY was not written/);
  assert.match(r.out, /OK     \.github: SYNC_APP_PRIVATE_KEY set in bestpractices-sync/);
  assert.match(r.out, /1 set, 1 failed/);
});

test("check reads the scoped environments too: clean when present and from one rotation", () => {
  const r = run(
    {
      ...CENTRAL_WORLD,
      secrets: {
        "alpha-env-janitor": both(FRESH),
        ".github-template-sync": sync(FRESH),
        ".github-bestpractices-sync": sync("2026-11-27T10:00:30Z"),
        ".github-org-audit": audit(FRESH),
        ".github-waiting-deployments": waiting(FRESH),
      },
    },
    ["check"],
  );
  assert.equal(r.status, 0, r.out + r.err);
  assert.match(r.out, /OK     \.github: SYNC_APP_PRIVATE_KEY in template-sync/);
  assert.match(r.out, /OK     \.github: SLACK_WEBHOOK_URL in waiting-deployments/);
  assert.match(r.out, /OK     \.github: AUDIT_APP_PRIVATE_KEY in org-audit/);
});

test("check flags a sync key that one environment missed, a missing secret and a missing scoped environment", () => {
  const world = {
    ...CENTRAL_WORLD,
    envs: { ...CENTRAL_WORLD.envs, "org-audit": [] },
    secrets: {
      ".github-template-sync": sync(FRESH),
      ".github-bestpractices-sync": ["SYNC_APP_PRIVATE_KEY " + OLD],
    },
  };
  const r = run(world, ["check"]);
  assert.equal(r.status, 1);
  assert.match(r.out, /DRIFT  \.github: SYNC_APP_CLIENT_ID is missing from bestpractices-sync/);
  assert.match(r.out, /DRIFT  \.github: SYNC_APP_PRIVATE_KEY is stale/);
  assert.match(r.out, /DRIFT  \.github: the org-audit environment is missing/);
});

const RELEASE_WORLD = { ...CENTRAL_WORLD, envs: { ...CENTRAL_WORLD.envs, release: ["alpha", ".github", "m3l-groundwork"] } };

test("the release App keys go to the release environment of every repository that has one", () => {
  const r = run(RELEASE_WORLD, ["set", "RELEASE_APP_PRIVATE_KEY"], VALUE);
  assert.equal(r.status, 0, r.err);
  assert.match(r.out, /OK     alpha: RELEASE_APP_PRIVATE_KEY set in release/);
  assert.match(r.out, /OK     \.github: RELEASE_APP_PRIVATE_KEY set in release/);
  assert.match(r.out, /OK     m3l-groundwork: RELEASE_APP_PRIVATE_KEY set in release/);
  assert.match(r.out, /3 set, 0 failed/);
  assert.doesNotMatch(r.log, /npm-publish/, "npm-publish holds no keys");
  for (const text of [r.log, r.out, r.err]) assert.ok(!text.includes(VALUE), "the value leaked");
});

test("the release App keys can be written to named repositories", () => {
  const one = run(RELEASE_WORLD, ["set", "RELEASE_APP_CLIENT_ID", "--repo", "m3l-groundwork"], "id");
  assert.equal(one.status, 0, one.err);
  assert.match(one.out, /1 set, 0 failed/);
  assert.match(one.log, /--env release --repo monte3l\/m3l-groundwork/);
  const two = run(RELEASE_WORLD, ["set", "RELEASE_APP_CLIENT_ID", "--repo", "alpha,m3l-groundwork"], "id");
  assert.equal(two.status, 0, two.err);
  assert.match(two.out, /2 set, 0 failed/);
});

test("a named repository without a release environment fails the run", () => {
  const r = run(RELEASE_WORLD, ["set", "RELEASE_APP_CLIENT_ID", "--repo", "m3l-mentor"], "id");
  assert.equal(r.status, 1);
  assert.match(r.out, /FAIL   m3l-mentor: has no release environment, so RELEASE_APP_CLIENT_ID was not written/);
  assert.doesNotMatch(r.log, /secret set/);
});

test("check reads a release environment where a repository has one, and flags a copy a rotation missed", () => {
  const r = run(
    {
      ...RELEASE_WORLD,
      secrets: {
        "alpha-release": release(FRESH),
        ".github-release": release(OLD),
        "m3l-groundwork-release": release(FRESH),
      },
    },
    ["check"],
  );
  assert.equal(r.status, 1);
  assert.match(r.out, /OK     alpha: RELEASE_APP_PRIVATE_KEY in release/);
  assert.match(r.out, /DRIFT  \.github: RELEASE_APP_PRIVATE_KEY is stale/);
  assert.doesNotMatch(r.out, /DRIFT  alpha: RELEASE/);
  assert.doesNotMatch(r.out, /RELEASE_APP_CLIENT_ID is stale/, "an identifier never rotates, so its dates are not compared");
});

test("a scoped environment that is not limited to main is refused", () => {
  const r = run({ ...CENTRAL_WORLD, open: [".github"] }, ["set", "SYNC_APP_PRIVATE_KEY"], VALUE);
  assert.equal(r.status, 1);
  assert.match(r.out, /FAIL   \.github: template-sync is not limited to main, so SYNC_APP_PRIVATE_KEY was not written/);
  assert.match(r.out, /0 set, 2 failed/);
  assert.doesNotMatch(r.log, /secret set/);
});

test("a refused write names the repository, fails the run, and still tries the others", () => {
  const r = run({ fail: ["alpha"] }, ["set", "JANITOR_APP_PRIVATE_KEY"], VALUE);
  assert.equal(r.status, 1);
  assert.match(r.out, /FAIL   alpha: JANITOR_APP_PRIVATE_KEY was refused in env-janitor/);
  assert.match(r.out, /OK     beta/);
  assert.match(r.out, /1 set, 1 failed/);
  assert.ok(!r.out.includes(VALUE) && !r.err.includes(VALUE));
});

test("an environment that is not limited to main is refused, never written, and the others still are", () => {
  for (const world of [{ open: ["alpha"] }, { extra: ["alpha"] }, { tag: ["alpha"] }]) {
    const r = run(world, ["set", "JANITOR_APP_PRIVATE_KEY"], VALUE);
    assert.equal(r.status, 1);
    assert.match(r.out, /FAIL   alpha: env-janitor is not limited to main, so JANITOR_APP_PRIVATE_KEY was not written/);
    assert.match(r.out, /OK     beta/);
    assert.doesNotMatch(r.log, /secret set .*monte3l\/alpha/, "nothing was written to the open environment");
    assert.ok(!r.out.includes(VALUE) && !r.err.includes(VALUE));
  }
});

test("--repo is held to the same rule", () => {
  const r = run({ open: ["beta"] }, ["set", "JANITOR_APP_CLIENT_ID", "--repo", "beta"], "id");
  assert.equal(r.status, 1);
  assert.doesNotMatch(r.log, /secret set/);
});

test("check flags an environment that is not limited to main", () => {
  const r = run(
    { envs: { "env-janitor": ["alpha"], "docs-cloudflare": [] }, secrets: { "alpha-env-janitor": both(FRESH) }, extra: ["alpha"] },
    ["check"],
  );
  assert.equal(r.status, 1);
  assert.match(r.out, /DRIFT  alpha: env-janitor is not limited to main/);
});

test("a name that is not in blueprint/env-secrets.json is refused before any call", () => {
  const r = run({}, ["set", "GITLEAKS_LICENSE"], VALUE);
  assert.equal(r.status, 2);
  assert.match(r.err, /not listed in blueprint\/env-secrets\.json/);
  assert.equal(r.log, "");
});

test("an empty value is refused", () => {
  const r = run({}, ["set", "CLOUDFLARE_API_TOKEN"], "");
  assert.equal(r.status, 2);
  assert.doesNotMatch(r.log, /secret set/);
});

test("set exits non-zero when no repository has the environment", () => {
  const r = run({ envs: { "env-janitor": [], "docs-cloudflare": [] } }, ["set", "JANITOR_APP_CLIENT_ID"], "id");
  assert.equal(r.status, 1);
  assert.match(r.out, /0 set, 0 failed/);
});

test("an environment read that fails with anything but 404 stops the run instead of skipping the repository", () => {
  const r = run({ broken: ["beta"] }, ["set", "JANITOR_APP_CLIENT_ID"], "id");
  assert.equal(r.status, 3);
  assert.match(r.err, /cannot read the environment env-janitor of beta/);
});

test("usage errors exit 2", () => {
  assert.equal(run({}, []).status, 2);
  assert.equal(run({}, ["frobnicate"]).status, 2);
  assert.equal(run({}, ["set"]).status, 2);
  assert.equal(run({}, ["check", "--repo", "alpha"]).status, 2);
});


test("check is clean when every copy is present and from the same rotation", () => {
  const r = run(
    {
      envs: { "env-janitor": ["alpha", "beta"], "docs-cloudflare": [], ...CENTRAL },
      secrets: {
        "alpha-env-janitor": both(FRESH),
        "beta-env-janitor": both("2026-11-27T10:00:30Z"),
        ".github-template-sync": sync(FRESH),
        ".github-bestpractices-sync": sync(FRESH),
        ".github-org-audit": audit(FRESH),
        ".github-waiting-deployments": waiting(FRESH),
        "m3l-groundwork-npm-publish": release(FRESH),
      },
    },
    ["check"],
  );
  assert.equal(r.status, 0, r.out + r.err);
  assert.match(r.out, /0 drift/);
});

test("check flags a copy that a rotation missed, and a copy that is missing", () => {
  const r = run(
    {
      envs: { "env-janitor": ["alpha", "beta"], "docs-cloudflare": [] },
      secrets: { "alpha-env-janitor": both(FRESH), "beta-env-janitor": ["JANITOR_APP_PRIVATE_KEY " + OLD] },
    },
    ["check"],
  );
  assert.equal(r.status, 1);
  assert.match(r.out, /DRIFT  beta: JANITOR_APP_CLIENT_ID is missing from env-janitor/);
  assert.match(r.out, /DRIFT  beta: JANITOR_APP_PRIVATE_KEY is stale/);
  assert.doesNotMatch(r.out, /DRIFT  alpha/);
});

test("check prints names and dates only", () => {
  const r = run({ envs: { "env-janitor": ["alpha"], "docs-cloudflare": [] }, secrets: { "alpha-env-janitor": both(FRESH) } }, ["check"]);
  assert.ok(!r.out.includes(VALUE));
  assert.doesNotMatch(r.log, /secret set/);
});
