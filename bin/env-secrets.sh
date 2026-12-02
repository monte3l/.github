#!/usr/bin/env bash
# SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
# SPDX-License-Identifier: MIT
#
# Sets or audits the secrets that live in a GitHub environment, listed in
# blueprint/env-secrets.json. This is the rotation command: one value goes to the
# environment of every repository that has it, so no copy is left behind with the
# old credential.
#
#   env-secrets.sh set NAME [--repo REPO[,REPO...] ... | --all] [--owner OWNER]
#   env-secrets.sh check [--owner OWNER]
#
#   set    reads the value from standard input (a hidden prompt on a terminal),
#          never from an argument, so it does not reach a process list or the
#          shell history. It sets NAME in the environment the JSON file maps it
#          to, in the repositories you select: --repo takes a name or a
#          comma-separated list and may be repeated, and --all (also the default
#          with no option) means every repository of OWNER that has the
#          environment. One value is written to every selected repository in one
#          run, so a rotation leaves no copy behind. A named repository that has
#          no such environment is reported as a failure, never skipped. An
#          environment that does not deploy from main only is refused, since a
#          secret in it is readable from any branch. A refused write names the
#          repository and never the value, and the run goes on to the others.
#          A secret of one repository only (the "scoped" part of the JSON file:
#          the SYNC_APP_* and AUDIT_APP_* keys of .github, the release App keys
#          of m3l-groundwork's npm-publish) is written to the environments that
#          list it in that repository, all in one run; naming another repository
#          for it is a usage error. A name that is both (the release App keys: a
#          release environment in each repository, and m3l-groundwork's
#          npm-publish) goes to the shared environment of every repository that
#          has it, except one whose scoped environment holds it instead.
#   check  prints each secret's name, repository and update time, and flags a
#          copy that is missing from an environment that exists, or older than
#          the newest copy of the same name by more than an hour (a rotation
#          that stopped halfway). It reads names and dates only.
#   --owner the organization (default monte3l)
#
# Exit codes: 0 done, 1 a write failed or check found drift, 2 usage or a missing
# tool, 3 a gh call failed. Needs gh with repository Environments and Secrets
# write for set, read for check, and jq.
set -eEuo pipefail
trap 'exit 3' ERR

here="$(cd "$(dirname "${BASH_SOURCE[0]}")/../blueprint" && pwd)"
map="$here/env-secrets.json"

usage() {
  sed -n '5,/^#   --owner/p' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 2
}

for tool in gh jq; do
  command -v "$tool" >/dev/null 2>&1 || { printf 'missing tool: %s\n' "$tool" >&2; exit 2; }
done

cmd="${1:-}"
[[ "$cmd" == "set" || "$cmd" == "check" ]] || usage
shift
name="" owner="monte3l" all=0
selected=()
if [[ "$cmd" == "set" ]]; then
  [[ $# -ge 1 && "$1" != -* ]] || usage
  name="$1"
  shift
fi
while [[ $# -gt 0 ]]; do
  case "$1" in
    --repo)
      list="${2:?--repo needs a name}"
      shift 2
      IFS=',' read -r -a parts <<<"$list"
      for part in "${parts[@]}"; do
        # A repository name is letters, digits, dots, hyphens and underscores, so an
        # odd argument is a usage error before any call, not a path in an API call.
        [[ "$part" =~ ^[A-Za-z0-9._-]+$ && "$part" != "." && "$part" != ".." ]] || { printf 'not a repository name: %s\n' "$part" >&2; exit 2; }
        case " ${selected[*]-} " in *" $part "*) ;; *) selected+=("$part") ;; esac
      done
      ;;
    --all) all=1; shift ;;
    --owner) owner="${2:?--owner needs a name}"; shift 2 ;;
    *) usage ;;
  esac
done
[[ "$cmd" == "set" || ( ${#selected[@]} -eq 0 && "$all" -eq 0 ) ]] || usage
[[ "$all" -eq 0 || ${#selected[@]} -eq 0 ]] || usage

# The repositories to look at: the ones named, or every live repository of the owner.
repos() {
  if [[ ${#selected[@]} -gt 0 ]]; then
    printf '%s\n' "${selected[@]}"
  else
    gh api --paginate "orgs/$owner/repos" --jq '.[] | select(.archived | not) | select(.fork | not) | .name'
  fi
}

# has_env REPO ENV: whether the repository has the environment. A 404 is "no";
# any other failure stops the run, since "no" would skip a repository silently.
has_env() {
  local out
  if out="$(gh api "repos/$owner/$1/environments/$2" 2>&1 >/dev/null)"; then
    return 0
  elif grep -q 'HTTP 404' <<<"$out"; then
    return 1
  fi
  printf 'cannot read the environment %s of %s: %s\n' "$2" "$1" "${out%%$'\n'*}" >&2
  exit 3
}

# env_locked REPO ENV: the environment deploys from the branch main only (a tag policy named main is not one), with the settings the baseline owns. A
# secret written to one that does not is readable from any branch, which is what an organization secret
# was, so the write is refused. A failed read stops the run (fail closed), it is never "not locked".
env_locked() {
  local settings names
  settings="$(gh api "repos/$owner/$1/environments/$2" --jq '.deployment_branch_policy | (.custom_branch_policies == true and .protected_branches == false)')"
  [[ "$settings" == "true" ]] || return 1
  names="$(gh api "repos/$owner/$1/environments/$2/deployment-branch-policies" --jq '[.branch_policies[] | "\(.type // "branch"):\(.name)"] | join(",")')"
  [[ "$names" == "branch:main" ]]
}

if [[ "$cmd" == "set" ]]; then
  # A secret is in the environment of every repository that has it, or (an App that
  # only one repository uses) in environments of that repository alone, the "scoped"
  # part of the file. A name may be in several environments: one rotation writes all.
  envs="$(jq -r --arg n "$name" '.environments | to_entries[] | select(.value | index($n)) | .key' "$map")"
  scoped_pairs="$(jq -r --arg n "$name" '(.scoped // {}) | to_entries[] | .key as $r | .value | to_entries[] | select(.value | index($n)) | "\($r) \(.key)"' "$map")"
  [[ -n "$envs$scoped_pairs" ]] || { printf '%s is not listed in blueprint/env-secrets.json\n' "$name" >&2; exit 2; }
  if [[ -z "$envs" && ${#selected[@]} -gt 0 ]]; then
    scoped_repos="$(awk '!seen[$1]++ { printf "%s%s", sep, $1; sep = ", " }' <<<"$scoped_pairs")"
    for part in "${selected[@]}"; do
      grep -q -- "^$part " <<<"$scoped_pairs" || { printf '%s is a secret of %s only, not of %s\n' "$name" "$scoped_repos" "$part" >&2; exit 2; }
    done
  fi

  if [[ -t 0 ]]; then
    read -r -s -p "Value for $name: " value
    printf '\n' >&2
  else
    value="$(cat)"
  fi
  [[ -n "$value" ]] || { printf 'no value given\n' >&2; exit 2; }

  # One line per copy to write: repository, environment, and whether its absence is a
  # failure. Over every repository a missing environment just means "not this one". A
  # repository the person named is different, and so is a scoped one: skipping
  # either would leave a copy with the old credential.
  targets=""
  if [[ -n "$envs" ]]; then
    repo_list="$(repos)"
    strict=0
    [[ ${#selected[@]} -eq 0 ]] || strict=1
    while IFS= read -r env; do
      [[ -n "$env" ]] || continue
      while IFS= read -r r; do
        [[ -n "$r" ]] || continue
        # A repository that keeps this secret in a scoped environment (the release App
        # keys of m3l-groundwork's npm-publish) is written there, not in the shared one.
        case $'\n'"$scoped_pairs" in *$'\n'"$r "*) continue ;; esac
        targets+="$r $env $strict"$'\n'
      done <<<"$repo_list"
    done <<<"$envs"
  fi
  while read -r r env; do
    [[ -n "$r" ]] || continue
    # With --repo, only the named repositories among the scoped ones.
    if [[ ${#selected[@]} -gt 0 ]]; then
      case " ${selected[*]} " in *" $r "*) ;; *) continue ;; esac
    fi
    targets+="$r $env 1"$'\n'
  done <<<"$scoped_pairs"

  failed=0 done_count=0
  while read -r r env strict; do
    [[ -n "$r" ]] || continue
    if ! has_env "$r" "$env"; then
      if [[ "$strict" == 1 ]]; then
        printf 'FAIL   %s: has no %s environment, so %s was not written\n' "$r" "$env" "$name"
        failed=$((failed + 1))
      fi
      continue
    fi
    if ! env_locked "$r" "$env"; then
      printf 'FAIL   %s: %s is not limited to main, so %s was not written\n' "$r" "$env" "$name"
      failed=$((failed + 1))
      continue
    fi
    if printf '%s' "$value" | gh secret set "$name" --env "$env" --repo "$owner/$r" >/dev/null 2>&1; then
      printf 'OK     %s: %s set in %s\n' "$r" "$name" "$env"
      done_count=$((done_count + 1))
    else
      printf 'FAIL   %s: %s was refused in %s\n' "$r" "$name" "$env"
      failed=$((failed + 1))
    fi
  done <<<"$targets"
  unset value
  printf '%s set, %s failed\n' "$done_count" "$failed"
  [[ "$failed" -eq 0 && "$done_count" -gt 0 ]] || exit 1
  exit 0
fi

# check: one row per copy, then the flags. Epoch seconds make the hour compare exact.
rows="$(mktemp)"
trap 'rm -f "$rows"' EXIT
drift=0
# check_copy REPO ENV WANTED: the flags and one row for each secret in WANTED (one name
# per line) that ENV should hold in REPO.
check_copy() {
  local r="$1" env="$2" wanted="$3" held secret line stamp epoch
  if ! env_locked "$r" "$env"; then
    printf 'DRIFT  %s: %s is not limited to main\n' "$r" "$env"
    drift=$((drift + 1))
  fi
  held="$(gh api "repos/$owner/$r/environments/$env/secrets" --jq '.secrets[] | "\(.name) \(.updated_at)"')"
  while IFS= read -r secret; do
    line="$(grep -F -- "$secret " <<<"$held" || true)"
    if [[ -z "$line" ]]; then
      printf 'DRIFT  %s: %s is missing from %s\n' "$r" "$secret" "$env"
      drift=$((drift + 1))
    else
      stamp="${line#* }"
      epoch="$(jq -nr --arg t "$stamp" '$t | fromdateiso8601')"
      printf '%s %s %s %s\n' "$secret" "$epoch" "$r" "$stamp" >>"$rows"
      printf 'OK     %s: %s in %s, updated %s\n' "$r" "$secret" "$env" "$stamp"
    fi
  done <<<"$wanted"
}
repo_list="$(repos)"
env_list="$(jq -r '.environments | keys[]' "$map")"
while IFS= read -r env; do
  while IFS= read -r r; do
    [[ -n "$r" ]] || continue
    has_env "$r" "$env" || continue
    check_copy "$r" "$env" "$(jq -r --arg e "$env" '.environments[$e][]' "$map")"
  done <<<"$repo_list"
done <<<"$env_list"
# A scoped repository's own environments must exist: nothing else holds those secrets.
scoped_list="$(jq -r '(.scoped // {}) | to_entries[] | .key as $r | .value | keys[] | "\($r) \(.)"' "$map")"
while read -r r env; do
  [[ -n "$r" ]] || continue
  if has_env "$r" "$env"; then
    check_copy "$r" "$env" "$(jq -r --arg r "$r" --arg e "$env" '.scoped[$r][$e][]' "$map")"
  else
    printf 'DRIFT  %s: the %s environment is missing\n' "$r" "$env"
    drift=$((drift + 1))
  fi
done <<<"$scoped_list"

# A copy more than an hour behind the newest of its name was not part of the last rotation.
if [[ -s "$rows" ]]; then
  # shellcheck disable=SC2094 # the file is only read while the loop runs, never written
  while read -r secret epoch r stamp; do
    newest="$(awk -v s="$secret" '$1 == s && $2 > m { m = $2 } END { print m }' "$rows")"
    if [[ $((newest - epoch)) -gt 3600 ]]; then
      printf 'DRIFT  %s: %s is stale (updated %s, newer copies exist)\n' "$r" "$secret" "$stamp"
      drift=$((drift + 1))
    fi
  done <"$rows"
fi
printf '%s drift\n' "$drift"
[[ "$drift" -eq 0 ]] || exit 1
