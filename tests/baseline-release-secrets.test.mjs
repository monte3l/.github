// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// The `release: app secrets` item of apply-repo-baseline.sh: the release App's two keys are secrets of the
// repository's own `release` environment, limited to main, and no longer organization secrets. Like
// baseline-env-secrets, this takes the real `report_release_app` and `env_secret_state` out of the script and
// runs them under the script's own shell options against a stub gh that answers by API path, so what is
// tested is the script's reading of the answers: a 404 is "none", any other failure is "unreadable" and is
// skipped, never reported as clean.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const root = path.join(import.meta.dirname, "..");
const lines = readFileSync(path.join(root, "bin", "apply-repo-baseline.sh"), "utf8").split("\n");

function definition(name) {
  const start = lines.findIndex((line) => line.startsWith(`${name}() {`));
  assert.ok(start >= 0, `${name}() is not in the script`);
  const end = lines.findIndex((line, i) => i > start && line === "}");
  return lines.slice(start, end + 1).join("\n");
}

const ERR404 = "gh: Not Found (HTTP 404)";
const ERR403 = "gh: Forbidden (HTTP 403)";
const BOTH = ["RELEASE_APP_CLIENT_ID", "RELEASE_APP_PRIVATE_KEY"];

/**
 * @param {{ env?: "404" | "403" | { custom?: boolean, branches?: string, held?: string[] }, org?: Record<string, { visibility: string, ids?: string[] }> }} world
 *   env: the release environment (default: limited to main, holding both keys). org: organization secrets by name.
 */
function run(world = {}, mode = "check") {
  const env = world.env ?? {};
  const present = env !== "404" && env !== "403";
  const envJson = present ? JSON.stringify({ deployment_branch_policy: { protected_branches: false, custom_branch_policies: env.custom !== false } }) : "";
  const held = present ? (env.held ?? BOTH) : [];
  const branches = present ? (env.branches ?? "branch:main") : "";
  const envCase = present ? `echo '${envJson}'` : `echo "${env === "404" ? ERR404 : ERR403}" >&2; return 1`;
  const secretsCase = present
    ? `printf '%s\\n' ${held.join(" ") || "''"}`
    : `echo "${env === "404" ? ERR404 : ERR403}" >&2; return 1`;
  const orgCases = Object.entries(world.org ?? {})
    .map(([name, v]) =>
      [
        `    "api orgs/monte3l/actions/secrets/${name} --jq .visibility") echo ${v.visibility} ;;`,
        `    "api --paginate orgs/monte3l/actions/secrets/${name}/repositories --jq .repositories[].id") printf '%s\\n' ${(v.ids ?? []).join(" ") || "''"} ;;`,
      ].join("\n"),
    )
    .join("\n");
  const program = `set -eEuo pipefail
trap 'exit 3' ERR
repo=monte3l/m3l-x mode=${mode} private=false ok=0 drift=0
here="${path.join(root, "blueprint")}"
live_repo='{"id":4242}'
skip() { printf 'SKIP   %s: %s\\n' "$1" "$2"; }
gh() {
  case "$*" in
    "api orgs/monte3l/installations --jq "*) echo 1 ;;
    "api --paginate user/installations/1/repositories --jq "*) echo monte3l/m3l-x ;;
    "api repos/monte3l/m3l-x/environments/release") ${envCase} ;;
    "api repos/monte3l/m3l-x/environments/release/deployment-branch-policies --jq "*) echo "${branches}" ;;
    "api repos/monte3l/m3l-x/environments/release/secrets --jq .secrets[].name") ${secretsCase} ;;
${orgCases}
    "api orgs/monte3l/actions/secrets/RELEASE_APP_"*" --jq .visibility") echo "${ERR404}" >&2; return 1 ;;
    *) echo "unexpected gh call: $*" >&2; return 9 ;;
  esac
}
${definition("env_secret_state")}
${definition("report_release_app")}
report_release_app
echo "ok=$ok drift=$drift"
`;
  const r = spawnSync("bash", ["-c", program], { encoding: "utf8" });
  return { status: r.status, out: r.stdout, err: r.stderr };
}

test("the release environment limited to main holds both keys, and no organization secret names the repository: clean", () => {
  const { status, out, err } = run();
  assert.equal(status, 0, err);
  assert.match(out, /OK     release: app secrets: held in the release environment/);
  assert.match(out, /drift=0/);
});

test("no release environment is drift, and says so rather than listing the keys as missing", () => {
  const { out } = run({ env: "404" });
  assert.match(out, /DRIFT  release: app secrets: there is no release environment$/m);
  assert.doesNotMatch(out, /not set in the release environment/);
});

test("an environment that is not limited to main is drift", () => {
  for (const env of [{ custom: false }, { branches: "branch:main,branch:dev" }, { branches: "tag:main" }, { branches: "" }]) {
    const { out } = run({ env });
    assert.match(out, /DRIFT  release: app secrets: the release environment is not limited to main/, JSON.stringify(env));
  }
});

test("a key the environment lacks is named, with the command to set it in apply mode only", () => {
  const check = run({ env: { held: ["RELEASE_APP_CLIENT_ID"] } }, "check");
  assert.match(check.out, /DRIFT  release: app secrets: RELEASE_APP_PRIVATE_KEY not set in the release environment/);
  assert.doesNotMatch(check.out, /bin\/env-secrets\.sh set/);
  const dry = run({ env: { held: ["RELEASE_APP_CLIENT_ID"] } }, "dry-run");
  assert.match(dry.out, /bin\/env-secrets\.sh set RELEASE_APP_PRIVATE_KEY --repo m3l-x/);
  assert.doesNotMatch(dry.out, /set RELEASE_APP_CLIENT_ID/);
});

test("an organization secret that still names the repository is drift, even when the environment holds both keys", () => {
  const { out } = run({ org: { RELEASE_APP_PRIVATE_KEY: { visibility: "selected", ids: ["7", "4242"] } } });
  assert.match(out, /DRIFT  release: app secrets: RELEASE_APP_PRIVATE_KEY still reach this repository as organization secrets/);
});

test("an organization secret visible to every repository is drift too", () => {
  const { out } = run({ org: { RELEASE_APP_CLIENT_ID: { visibility: "all" } } });
  assert.match(out, /DRIFT  release: app secrets: RELEASE_APP_CLIENT_ID still reach this repository as organization secrets/);
});

test("an environment the token cannot read is skipped, never reported clean", () => {
  const { status, out } = run({ env: "403" });
  assert.equal(status, 0);
  assert.match(out, /SKIP   release: app secrets: cannot read the release environment/);
  assert.doesNotMatch(out, /OK     release: app secrets/);
  assert.match(out, /ok=1 drift=0/, "only the installation counts as ok");
});
