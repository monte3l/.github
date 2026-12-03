#!/usr/bin/env bash
# SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
# SPDX-License-Identifier: MIT
#
# Tests for bin/new-repo.sh with gh, npm, dig and the baseline stubbed, and a local bare repository as
# the remote. Nothing touches GitHub, the network or your git identity.
#
#   bash tests/new-repo.test.sh                       # with the bash on PATH
#   BASH_BIN=/bin/bash bash tests/new-repo.test.sh    # run the script under test with another bash (macOS 3.2)
#
# It copies the repository's moving parts into a temporary directory, adds a project that does not exist on
# GitHub, and runs the script against stubs. A hand-built fixture is what lets the order of steps, the
# refusals and the failure paths be asserted without creating anything real.
#
# Scaffolding is three steps, and so are these tests: --prepare makes the project folder, `fill` plays the
# owner writing the documents, and --apply turns the folder into the repository. `prep` does the first two.
# The check strings are single-quoted on purpose: `eval` expands them later, when RC, OUT and LOG hold the
# values of that case. Shellcheck cannot see either the expansion or the reads.
# shellcheck disable=SC2016,SC2034
set -uo pipefail
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
T="$(mktemp -d "${TMPDIR:-/tmp}/new-repo-test.XXXXXX")"; trap 'rm -rf "$T"' EXIT
pass=0; failn=0
ok() { pass=$((pass+1)); }
bad() { failn=$((failn+1)); printf 'FAIL: %s\n' "$*"; printf '      last output (RC=%s): %s\n' "${RC:-}" "$(printf '%s' "${OUT:-}" | tail -n 4 | cut -c1-200 | paste -sd'|' -)"; }
check() { if eval "$2"; then ok; else bad "$1  [$2]"; fi; }

# a copy of the repo's moving parts, with one extra project that does not exist on GitHub
mkdir -p "$T/repo"
cp -R "$SRC/bin" "$SRC/blueprint" "$SRC/workflow-templates" "$SRC/LICENSE" "$SRC/LICENSES" "$SRC/.node-version" "$T/repo/"
jq '. + [{"repo":"zz-test-repo","site":"https://zz-test-repo.monte3l.com","card":"c","description":"A test repository","topics":["testing","bootstrap"]}]' \
  "$T/repo/blueprint/projects.json" > "$T/p.json" && mv "$T/p.json" "$T/repo/blueprint/projects.json"
SCRIPT="$T/repo/bin/new-repo.sh"
# The folder every project lives in, and this project's own: where --prepare puts it and --apply pushes from.
PROJECTS="$T/projects"; FOLDER="$PROJECTS/zz-test-repo"
mkdir -p "$PROJECTS"

mkdir -p "$T/stubs" "$T/remotes/monte3l"
git init -q --bare -b main "$T/remotes/monte3l/zz-test-repo.git"
printf '[user]\n\tname = Test\n\temail = test@example.com\n' > "$T/gitconfig"
# Every git call in this file, and in the script under test, uses this identity and never the real one.
export GIT_CONFIG_GLOBAL="$T/gitconfig" GIT_CONFIG_SYSTEM=/dev/null

cat > "$T/stubs/gh" <<'STUB'
#!/usr/bin/env bash
echo "gh $*" >> "$LOG"
case "$*" in
  "api repos/monte3l/zz-test-repo --jq .full_name")
    if [[ -n "${STUB_EXISTS:-}" ]]; then echo monte3l/zz-test-repo; exit 0; fi
    if [[ -n "${STUB_500:-}" ]]; then echo "gh: Server Error (HTTP 500)" >&2; exit 1; fi
    echo "gh: Not Found (HTTP 404)" >&2; exit 1 ;;
  "api repos/monte3l/zz-test-repo --jq .id") echo 4242 ;;
  "api --paginate user/installations"*) echo "gh: You must authenticate with an access token authorized to a GitHub App (HTTP 403)" >&2; exit 1 ;;
  "api --paginate orgs/monte3l/installations --jq"*)
    [[ -z "${STUB_LIST_FAIL:-}" ]] || { echo "gh: boom (HTTP 500)" >&2; exit 1; }
    printf 'monte3l-release 1\nmonte3l-env-janitor 2\nmonte3l-audit 3\n'; [[ -n "${STUB_NO_SYNC:-}" ]] || printf 'monte3l-sync 4\n'; printf 'other-app 9\n' ;;
  "auth status"*) echo "  - Token scopes: ${STUB_SCOPES:-'admin:org', 'repo', 'workflow'}"; [[ -z "${STUB_AUTH_FAIL:-}" ]] || exit 1 ;;
  "api -X PUT user/installations/"*) [[ -z "${STUB_PUT_FAIL:-}" ]] || exit 1 ;;
  "api -X PUT orgs/monte3l/actions/secrets/"*) [[ -z "${STUB_SECRET_FAIL:-}" ]] || exit 1 ;;
  "api -X PUT repos/monte3l/zz-test-repo/immutable-releases") [[ -z "${STUB_IMMUTABLE_FAIL:-}" ]] || exit 1 ;;
  "repo create"*) [[ -z "${STUB_CREATE_FAIL:-}" ]] || { echo "gh: boom" >&2; exit 1; } ;;
  "repo edit"*) ;;
  "workflow run environments.yml -R monte3l/zz-test-repo") [[ -z "${STUB_DISPATCH_FAIL:-}" ]] || exit 1 ;;
  "run list -R monte3l/zz-test-repo --workflow environments.yml --limit 1 --event workflow_dispatch"*) [[ -n "${STUB_NO_RUN:-}" ]] || echo 777 ;;
  "run view 777 -R monte3l/zz-test-repo --json status,conclusion"*) if [[ -n "${STUB_JANITOR_FAIL:-}" ]]; then echo "completed failure"; elif [[ -n "${STUB_JANITOR_PENDING:-}" ]]; then echo "in_progress "; else echo "completed success"; fi ;;
  "release verify --help") [[ -z "${STUB_GH_OLD:-}" ]] || exit 1 ;;
  "api -X PUT repos/monte3l/zz-test-repo/environments/docs-cloudflare"*) [[ -z "${STUB_ENV_FAIL:-}" ]] || exit 1 ;;
  "api -X POST repos/monte3l/zz-test-repo/environments/docs-cloudflare/deployment-branch-policies"*) [[ -z "${STUB_ENV_FAIL:-}" ]] || exit 1 ;;
  "api -X PUT repos/monte3l/zz-test-repo/environments/env-janitor"*) [[ -z "${STUB_ENV_FAIL:-}" ]] || exit 1 ;;
  "api -X POST repos/monte3l/zz-test-repo/environments/env-janitor/deployment-branch-policies"*) [[ -z "${STUB_ENV_FAIL:-}" ]] || exit 1 ;;
  "api -X PUT repos/monte3l/zz-test-repo/environments/release"*) [[ -z "${STUB_ENV_FAIL:-}" ]] || exit 1 ;;
  "api -X POST repos/monte3l/zz-test-repo/environments/release/deployment-branch-policies"*) [[ -z "${STUB_ENV_FAIL:-}" ]] || exit 1 ;;
  *) echo "unexpected gh call: $*" >&2; exit 9 ;;
esac
STUB
cat > "$T/stubs/npx" <<'STUB'
#!/usr/bin/env bash
# Scaffolding never runs the groundwork CLI: any call to npx is a bug in the script under test.
echo "npx $*" >> "$LOG"
exit 9
STUB
cat > "$T/stubs/baseline" <<'STUB'
#!/usr/bin/env bash
echo "baseline $*" >> "$LOG"
case "$2" in
  --apply) exit "${STUB_APPLY_RC:-0}" ;;
  --check) printf 'OK     a thing\n'; [[ -z "${STUB_DRIFT:-}" ]] || printf 'DRIFT  release: config\n'; exit "${STUB_CHECK_RC:-$([[ -n "${STUB_DRIFT:-}" ]] && echo 1 || echo 0)}" ;;
esac
STUB
cat > "$T/stubs/npm" <<'STUB'
#!/usr/bin/env bash
echo "npm $* (in $PWD)" >> "$LOG"
case "$1" in
  ci) [[ -z "${STUB_NPM_CI_FAIL:-}" ]] || exit 1 ;;
esac
STUB
cat > "$T/stubs/design-sync" <<'STUB'
#!/usr/bin/env bash
echo "design-sync $*" >> "$LOG"
mkdir -p "$2/design/source/docs-kit"
echo "/* tokens */" > "$2/design/tokens.css"
echo "0000  design/tokens.css" > "$2/design/SHA256SUMS"
cat > "$2/design/source/docs-kit/build.mjs" <<'JS'
import { appendFileSync } from "node:fs";
appendFileSync(process.env.LOG, "gate ran\n");
process.exit(process.env.STUB_GATE_FAIL ? 1 : 0);
JS
STUB
cat > "$T/stubs/dig" <<'STUB'
#!/usr/bin/env bash
echo "dig $*" >> "$LOG"
[[ -z "${STUB_DIG:-}" ]] || echo "cname.example.net."
STUB
chmod +x "$T/stubs/"*

run() { # run ARGS... ; env passes through; sets OUT, RC, LOG
  LOG="$T/log.$RANDOM"; : > "$LOG"; export LOG
  OUT="$(PATH="$T/stubs:$PATH" GIT_CONFIG_GLOBAL="$T/gitconfig" GIT_CONFIG_SYSTEM=/dev/null NEW_REPO_ROOT="$PROJECTS" NEW_REPO_POLL_SECONDS=0 NEW_REPO_BASELINE="$T/stubs/baseline" NEW_REPO_DESIGN_SYNC="${DESIGN_SYNC_OVERRIDE-$T/stubs/design-sync}" NEW_REPO_REMOTE_BASE="${REMOTE_BASE_OVERRIDE:-file://$T/remotes}" "${BASH_BIN:-bash}" "$SCRIPT" "$@" 2>&1 </dev/null)"; RC=$?
}
# rc_ok: the run is clean (0), or its only MANUAL lines are the release App keys, which a run without a terminal
# leaves for a person to set in the release environment (exit 1).
rc_ok() { [[ $RC == 0 ]] || { [[ $RC == 1 ]] && ! grep '^MANUAL' <<<"$OUT" | grep -qv 'RELEASE_APP'; }; }
reset_remote() { rm -rf "$T/remotes/monte3l/zz-test-repo.git"; git init -q --bare -b main "$T/remotes/monte3l/zz-test-repo.git"; }
# fill: the owner writes the five gated documents. Only the absence of a placeholder matters to the script.
fill() {
  printf '# Security Policy\n\nThe policy of a test repository.\n' > "$FOLDER/SECURITY.md"
  printf -- '---\nreviewed: 2026-11-30\n---\n\n# Roadmap\n\n## Now\n\nWriting it.\n\n## Next 12 months\n\nMore.\n\n## Known limits\n\nSome.\n\n## Unverified\n\nNothing yet.\n\n## What this project will not do\n\nMuch.\n' > "$FOLDER/ROADMAP.md"
  printf '# zz-test-repo\n\nA test repository.\n' > "$FOLDER/README.md"
  printf '# zz-test-repo: design\n\n## Context\n\nIt exists.\n' > "$FOLDER/docs/design.md"
  printf '# CLAUDE.md\n\nA test repository.\n' > "$FOLDER/.claude/CLAUDE.md"
}
# prep ARGS...: a fresh remote and a fresh folder, prepared with ARGS and finished. PREP_LOG keeps the prepare's log.
prep() {
  rm -rf "$FOLDER"; reset_remote
  run zz-test-repo "$@" --prepare; PREP_LOG="$LOG"; PREP_OUT="$OUT"; PREP_RC=$RC
  fill
}
remote_files() { git -C "$T/remotes/monte3l/zz-test-repo.git" ls-tree -r --name-only main; }

# ---- plan mode creates nothing
rm -rf "$FOLDER"
run zz-test-repo --kind library
check "plan exits 0" '[[ $RC == 0 ]]'
check "plan says nothing was created" 'grep -q "Nothing was created" <<<"$OUT"'
check "plan lists files" 'grep -q "+ .github/workflows/gitleaks.yml" <<<"$OUT"'
check "plan makes no create/edit/put call" '! grep -qE "^gh (repo|api -X)" "$LOG"'
check "plan calls no baseline" '! grep -q "^baseline" "$LOG"'
check "plan lists placeholders for a person" 'grep -q "REPLACE-WITH-PACKAGE" <<<"$OUT"'
check "plan warns gpgsign is off" 'grep -q "commit.gpgsign is not on" <<<"$OUT"'
check "plan creates no folder" '[[ ! -e "$FOLDER" ]]'
check "plan names the folder and says it is absent" 'grep -q "^folder: $FOLDER (absent)" <<<"$OUT"'
check "plan says to prepare first" 'grep -q "Run with --prepare to create the folder" <<<"$OUT"'
check "plan lists the documents a person writes first" 'grep -q "A person writes these before --apply" <<<"$OUT" && grep -q "  README.md:" <<<"$OUT" && grep -q "  docs/design.md:" <<<"$OUT" && grep -q "  .claude/CLAUDE.md:" <<<"$OUT" && grep -q "  ROADMAP.md:" <<<"$OUT"'
check "plan never runs the groundwork CLI" '! grep -q "^npx" "$LOG" && ! grep -q "groundwork" <<<"$OUT"'
run zz-test-repo
check "no kind is noted" 'grep -q "No --kind" <<<"$OUT"'
check "no kind writes no release config" '! grep -q "release-please-config.json" <<<"$OUT"'
run zz-test-repo --private --kind simple
check "private is noted" 'grep -q "Private:" <<<"$OUT"'
run zz-test-repo --claude --kind simple
check "claude adds claude.yml" 'grep -q "+ .github/workflows/claude.yml" <<<"$OUT"'
run zz-test-repo --kind simple
check "verify.yml is always written" 'grep -q "+ .github/workflows/verify.yml" <<<"$OUT"'
check "the new starters are listed" 'for f in docs/design.md .claude/CLAUDE.md .claude/settings.json knowledge/CLAUDE.md knowledge/README.md knowledge/log.md knowledge/raw/.gitkeep knowledge/wiki/.gitkeep; do grep -q "+ $f" <<<"$OUT" || exit 1; done'
check "no hook-wiring todo is left: the settings starter wires them" '! grep -q "wire .claude/hooks" <<<"$OUT"'
check "the plan states the documents ride the first push step by step" 'grep -q "check the folder $FOLDER" <<<"$OUT" && grep -q "git init the folder" <<<"$OUT" && grep -q "make one signed-off commit and create" <<<"$OUT"'

# ---- refusals
run zz-test-repo --kind bogus
check "unknown kind is refused (2)" '[[ $RC == 2 ]] && grep -q "is not a kind" <<<"$OUT"'
run not-in-projects
check "project not in projects.json is refused (2)" '[[ $RC == 2 ]] && grep -q "not in blueprint/projects.json" <<<"$OUT"'
STUB_EXISTS=1 run zz-test-repo
check "existing repository is refused (2)" '[[ $RC == 2 ]] && grep -q "already exists" <<<"$OUT"'
STUB_EXISTS=1 run zz-test-repo --prepare
check "--prepare refuses an existing repository too, and makes no folder" '[[ $RC == 2 ]] && grep -q "already exists" <<<"$OUT" && [[ ! -e "$FOLDER" ]]'
STUB_500=1 run zz-test-repo
check "an unclear answer is a failure (3), not free" '[[ $RC == 3 ]]'
run "bad name!"
check "bad name is refused (2)" '[[ $RC == 2 ]]'
run zz-test-repo --yes
check "--yes without --apply is refused (2)" '[[ $RC == 2 ]]'
run zz-test-repo --kind
check "--kind without a value is refused (2)" '[[ $RC == 2 ]]'
run zz-test-repo --bogus
check "unknown flag is refused (2)" '[[ $RC == 2 ]]'
run zz-test-repo --scaffold
check "--scaffold is gone: refused (2)" '[[ $RC == 2 ]] && grep -q "cannot use" <<<"$OUT"'
run zz-test-repo --prepare --apply
check "--prepare and --apply together are refused (2)" '[[ $RC == 2 ]] && grep -q "separate steps" <<<"$OUT" && [[ ! -e "$FOLDER" ]]'
run zz-test-repo --apply --prepare
check "--apply and --prepare together are refused (2), in either order" '[[ $RC == 2 ]] && grep -q "separate steps" <<<"$OUT"'
run zz-test-repo --yes --prepare
check "--yes with --prepare is refused (2)" '[[ $RC == 2 ]]'

# ---- prepare: the folder, and nothing else
rm -rf "$FOLDER"; reset_remote
run zz-test-repo --kind simple --prepare
check "prepare exits 0" '[[ $RC == 0 ]]'
check "prepare creates the project folder with the starters in it" '[[ -f "$FOLDER/README.md" && -f "$FOLDER/docs/design.md" && -f "$FOLDER/.claude/CLAUDE.md" && -f "$FOLDER/.claude/settings.json" && -f "$FOLDER/knowledge/CLAUDE.md" && -f "$FOLDER/.github/workflows/verify.yml" ]]'
check "prepare puts the knowledge skeleton's empty folders in" '[[ -f "$FOLDER/knowledge/raw/.gitkeep" && -f "$FOLDER/knowledge/wiki/.gitkeep" ]]'
check "prepare writes no root CLAUDE.md (a plugin repository must not have one)" '[[ ! -e "$FOLDER/CLAUDE.md" ]]'
check "prepare does not make it a git repository" '[[ ! -e "$FOLDER/.git" ]]'
check "prepare creates nothing remote and runs no baseline" '! grep -qE "^gh (repo|api -X|workflow)" "$LOG" && ! grep -q "^baseline" "$LOG" && ! grep -q "^npx" "$LOG"'
check "prepare says what to write next" 'grep -q "Write these next" <<<"$OUT" && grep -q "  ROADMAP.md:" <<<"$OUT"'
check "prepare says how to read the folder again" 'grep -q "bin/new-repo.sh zz-test-repo --kind simple$" <<<"$OUT"'
check "the preview of the files does not claim a README is filled" 'grep -q "prepared: $FOLDER" <<<"$OUT"'
run zz-test-repo --kind simple --prepare
check "prepare again refuses a folder that is not empty (2), and keeps it" '[[ $RC == 2 ]] && grep -q "not an empty folder" <<<"$OUT" && [[ -f "$FOLDER/README.md" ]]'
rm -rf "$FOLDER"; mkdir -p "$FOLDER"
run zz-test-repo --kind simple --prepare
check "an empty folder is fine to prepare into" '[[ $RC == 0 && -f "$FOLDER/README.md" ]]'
rm -rf "$FOLDER"; printf x > "$FOLDER"
run zz-test-repo --kind simple --prepare
check "a file where the folder should be is refused (2)" '[[ $RC == 2 && -f "$FOLDER" ]]'
rm -f "$FOLDER"
rm -rf "$FOLDER"
DESIGN_SYNC_OVERRIDE=/usr/bin/false run zz-test-repo --kind simple --docs --prepare
check "a --prepare that fails half way removes the folder it made (3)" '[[ $RC == 3 && ! -e "$FOLDER" ]]'
run zz-test-repo --kind simple --docs --prepare
check "...so the next --prepare is not refused for a half-made folder" '[[ $RC == 0 && -f "$FOLDER/design/SHA256SUMS" ]]'
check "--docs vendors the design at prepare, into the folder, at the pinned tag" 'grep -q "^design-sync v[0-9][0-9.]* $FOLDER" "$LOG"'
rm -rf "$FOLDER"
STUB_GH_OLD=1 run zz-test-repo --kind simple --docs --prepare
check "an old gh is refused at --prepare, before anything is made (2)" '[[ $RC == 2 ]] && grep -q "gh is too old for --docs" <<<"$OUT" && [[ ! -e "$FOLDER" ]]'

# ---- plan mode reads the folder as it is
prep --kind simple
check "prep: the folder was prepared" '[[ $PREP_RC == 0 ]]'
run zz-test-repo --kind simple
check "plan with a finished folder: nothing blocks, and it says so" '[[ $RC == 0 ]] && grep -q "^folder: $FOLDER (present)" <<<"$OUT" && ! grep -q "A person writes these before --apply" <<<"$OUT" && grep -q "Run again with --apply" <<<"$OUT"'
printf '# zz-test-repo\n\n{One short paragraph: what it is.}\n' > "$FOLDER/README.md"
run zz-test-repo --kind simple
check "plan reads the README the owner wrote, not the starter: a placeholder left blocks" 'grep -q "A person writes these before --apply" <<<"$OUT" && grep -q "  README.md: {One short paragraph: what it is.}" <<<"$OUT" && grep -q "will refuse until the documents above are written" <<<"$OUT"'
check "...and it names only what is left, not the documents already finished" '! grep -q "  ROADMAP.md:" <<<"$OUT" && ! grep -q "  docs/design.md:" <<<"$OUT"'
check "plan leaves the folder alone" '[[ ! -e "$FOLDER/.git" ]]'
printf '# zz-test-repo\n\n```json\n{ "a": 1 }\n```\n\nUse `{x y}` freely.\n' > "$FOLDER/README.md"
run zz-test-repo --kind simple
check "braces in code the owner wrote are not placeholders" '! grep -q "A person writes these before --apply" <<<"$OUT"'
rm "$FOLDER/docs/design.md"
run zz-test-repo --kind simple
check "a gated document that was deleted blocks" 'grep -q "  docs/design.md: the file is missing" <<<"$OUT"'
prep --kind simple
run zz-test-repo --kind simple --claude
check "the plan says --apply will refuse when the options differ from --prepare, not 'run again'" 'grep -q "will refuse: the folder lacks files these options render (.github/workflows/claude.yml)" <<<"$OUT" && ! grep -q "Run again with --apply" <<<"$OUT"'
git -C "$FOLDER" init -q -b main
run zz-test-repo --kind simple
check "the plan says --apply will refuse a folder that is already a git repository" 'grep -q "will refuse: the folder is already a git repository" <<<"$OUT"'

# ---- apply refuses, and creates nothing
rm -rf "$FOLDER"
run zz-test-repo --kind simple --apply --yes
check "apply with no folder is refused (2): prepare first" '[[ $RC == 2 ]] && grep -q "does not exist: run bin/new-repo.sh zz-test-repo --kind simple --prepare first" <<<"$OUT" && ! grep -q "^gh repo create" "$LOG"'
rm -rf "$FOLDER"; reset_remote
run zz-test-repo --kind simple --prepare
run zz-test-repo --kind simple --apply --yes
check "apply with the documents unwritten is refused (2), listing them, and creates nothing" '[[ $RC == 2 ]] && grep -q "still hold a placeholder" <<<"$OUT" && grep -q "  README.md:" <<<"$OUT" && grep -q "  ROADMAP.md:" <<<"$OUT" && ! grep -q "^gh repo create" "$LOG" && [[ ! -e "$FOLDER/.git" ]]'
check "...and it says the first push is the reason" 'grep -q "ride the first push" <<<"$OUT"'
fill
printf -- '---\nreviewed: 2026-11-30\n---\n\n# Roadmap\n\n## Now\n\n{What is being worked on.}\n' > "$FOLDER/ROADMAP.md"
run zz-test-repo --kind simple --apply --yes
check "one unwritten document is enough to refuse (2)" '[[ $RC == 2 ]] && grep -q "  ROADMAP.md:" <<<"$OUT" && ! grep -q "  README.md:" <<<"$OUT" && ! grep -q "^gh repo create" "$LOG"'
prep --kind simple
printf '# Security Policy\n\n{what it contains, in two sentences}.\n' > "$FOLDER/SECURITY.md"
run zz-test-repo --kind simple --apply --yes
check "SECURITY.md is gated: the first real run showed its prompts become drift that a later PR cannot fix (2)" '[[ $RC == 2 ]] && grep -q "  SECURITY.md: {what it contains" <<<"$OUT" && ! grep -q "^gh repo create" "$LOG"'
check "a refusal makes no repository, no folder change and no organization write" '! grep -qE "^gh (repo|api -X)" "$LOG" && [[ ! -e "$FOLDER/.git" ]] && ! grep -q "^baseline" "$LOG"'
prep --kind simple
git -C "$FOLDER" init -q -b main
run zz-test-repo --kind simple --apply --yes
check "a folder that is already a git repository is refused (2)" '[[ $RC == 2 ]] && grep -q "is already a git repository" <<<"$OUT" && ! grep -q "^gh repo create" "$LOG"'
check "...and its .git is not removed: this run did not make it" '[[ -d "$FOLDER/.git" ]]'
prep --kind simple
run zz-test-repo --kind simple --claude --apply --yes
check "apply with other options than --prepare had is refused (2), naming the missing file" '[[ $RC == 2 ]] && grep -q "lacks files these options render: .*claude.yml" <<<"$OUT" && grep -q "prepared with other options" <<<"$OUT" && ! grep -q "^gh repo create" "$LOG"'
prep
run zz-test-repo --kind simple --apply --yes
check "a kind the folder was not prepared with is caught the same way (2): no release config" '[[ $RC == 2 ]] && grep -q "release-please" <<<"$OUT" && ! grep -q "^gh repo create" "$LOG" && [[ ! -e "$FOLDER/.git" ]]'
prep --kind simple
run zz-test-repo --kind simple --apply
check "apply with no terminal and no --yes is refused (2), after the folder checks" '[[ $RC == 2 ]] && grep -q "needs a terminal" <<<"$OUT" && ! grep -q "^gh repo create" "$LOG" && [[ ! -e "$FOLDER/.git" ]]'
STUB_SCOPES="'repo', 'admin:org'" run zz-test-repo --kind simple --apply --yes
check "a token without workflow scope is refused before anything is created (2)" '[[ $RC == 2 ]] && grep -q "lacks the workflow scope" <<<"$OUT" && ! grep -q "^gh repo create" "$LOG"'
STUB_SCOPES="'repo', 'workflow'" run zz-test-repo --kind simple --apply --yes
check "a token without admin:org is refused (2)" '[[ $RC == 2 ]] && grep -q "admin:org" <<<"$OUT"'
STUB_SCOPES="'repo', 'workflow'" run zz-test-repo --kind simple
check "plan does not need the scopes" '[[ $RC == 0 ]]'
STUB_SCOPES="'repo', 'workflow', 'admin:org_hook'" run zz-test-repo --kind simple --apply --yes
check "admin:org_hook is not admin:org" '[[ $RC == 2 ]] && grep -q "admin:org scope" <<<"$OUT"'
STUB_EXISTS=1 run zz-test-repo --kind bogus
check "a bad kind is refused before GitHub is asked (2)" '[[ $RC == 2 ]] && grep -q "is not a kind" <<<"$OUT" && ! grep -q "^gh api" "$LOG"'

# ---- apply
prep --kind simple
run zz-test-repo --kind simple --apply --yes
check "apply: exit 0 when the check is clean (only the release keys are left for a person), with the documents written" 'rc_ok'
check "apply: a document the owner wrote is not reported as unfilled" '! grep -q "fill in README.md" <<<"$OUT" && ! grep -q "fill in ROADMAP.md" <<<"$OUT" && ! grep -q "fill in docs/design.md" <<<"$OUT"'
check "apply: public repo created with description and site" 'grep -q "^gh repo create monte3l/zz-test-repo --public --description=A test repository --homepage=https://zz-test-repo.monte3l.com" "$LOG"'
check "apply: both topics set" 'grep -q "add-topic testing" "$LOG" && grep -q "add-topic bootstrap" "$LOG"'
check "apply: baseline --apply then --check" 'awk "/^baseline/{print \$3}" "$LOG" | paste -sd, - | grep -q "^--apply,--check$"'
check "apply: order is create, Apps, secrets, topics, baseline apply, check" 'awk "/^gh repo create/{a=NR} /^gh repo edit/{b=NR} /^baseline .* --apply/{c=NR} /^gh api -X PUT user/{d=NR} /^gh api -X PUT orgs/{f=NR} /^baseline .* --check/{e=NR} END{exit !(a<d && d<f && f<b && b<c && c<e)}" "$LOG"'
check "apply: all four Apps added, other-app not" '[[ $(grep -c "^gh api -X PUT user/installations" "$LOG") == 4 ]] && grep -q "installations/4/repositories/4242" "$LOG" && ! grep -q "installations/9/" "$LOG"'
check "apply: main was pushed with files" 'remote_files | grep -q "^.github/workflows/gitleaks.yml$"'
check "apply: the documents the owner wrote are in the first push" 'remote_files | grep -q "^docs/design.md$" && remote_files | grep -q "^.claude/CLAUDE.md$" && remote_files | grep -q "^knowledge/CLAUDE.md$" && remote_files | grep -q "^.claude/settings.json$"'
check "apply: and they are the text the owner wrote, not the starters" 'git -C "$T/remotes/monte3l/zz-test-repo.git" show main:docs/design.md | grep -q "^It exists.$" && ! git -C "$T/remotes/monte3l/zz-test-repo.git" show main:README.md | grep -q "{"'
check "apply: the empty knowledge folders are pushed" 'remote_files | grep -q "^knowledge/raw/.gitkeep$" && remote_files | grep -q "^knowledge/wiki/.gitkeep$"'
check "apply: the settings starter that wires the hooks is pushed as it was rendered" 'git -C "$T/remotes/monte3l/zz-test-repo.git" show main:.claude/settings.json | jq -e ".hooks.PreToolUse | length == 2" >/dev/null'
check "apply: commit is signed off" 'git -C "$T/remotes/monte3l/zz-test-repo.git" log -1 --format=%B main | grep -q "^Signed-off-by: Test <test@example.com>$"'
check "apply: one commit only" '[[ $(git -C "$T/remotes/monte3l/zz-test-repo.git" rev-list --count main) == 1 ]]'
check "apply: release placeholder removed, version 0.0.0" 'git -C "$T/remotes/monte3l/zz-test-repo.git" show main:.release-please-manifest.json | grep -q "0.0.0" && ! git -C "$T/remotes/monte3l/zz-test-repo.git" show main:release-please-config.json | grep -q bootstrap-sha'
check "apply: sync snippet printed" 'grep -q "\"zz-test-repo\": { \"flags\": \[\] }" <<<"$OUT"'
check "apply: the folder is the checkout: a git repository on main with origin and an upstream" '[[ "$(git -C "$FOLDER" rev-parse --abbrev-ref HEAD)" == main && "$(git -C "$FOLDER" rev-parse --abbrev-ref "@{u}")" == origin/main && "$(git -C "$FOLDER" remote get-url origin)" == "file://$T/remotes/monte3l/zz-test-repo.git" ]]'
check "apply: the folder is clean and its commit is the pushed one" '[[ -z "$(git -C "$FOLDER" status --porcelain)" && "$(git -C "$FOLDER" rev-parse HEAD)" == "$(git -C "$T/remotes/monte3l/zz-test-repo.git" rev-parse main)" ]]'
check "apply: no temporary copy is left to find: no kept: line" '! grep -q "^kept:" <<<"$OUT"'
check "apply: the hand-off to the groundwork bootstrap is stated" 'grep -q "scaffolding is done. Next is the groundwork bootstrap" <<<"$OUT" && grep -q "adopt mode" <<<"$OUT"'
check "apply: the groundwork CLI is never run" '! grep -q "^npx" "$LOG"'

prep --kind simple
STUB_PUT_FAIL=1 run zz-test-repo --kind simple --apply --yes
check "a refused App call is MANUAL, not a crash" 'grep -q "MANUAL monte3l-release" <<<"$OUT" && [[ $RC == 1 ]]'
prep --kind simple
STUB_DRIFT=1 run zz-test-repo --kind simple --apply --yes
check "drift in the final check shows and is exit 1" 'grep -q "DRIFT  release: config" <<<"$OUT" && [[ $RC == 1 ]]'
prep --kind simple
STUB_CREATE_FAIL=1 run zz-test-repo --kind simple --apply --yes
check "create failure is 3 with no recovery text" '[[ $RC == 3 ]] && ! grep -q "was created before that" <<<"$OUT"'
check "...and the .git this run made is gone, so --apply can run again" '[[ ! -e "$FOLDER/.git" && -f "$FOLDER/README.md" && "$(cat "$FOLDER/docs/design.md")" == *"It exists."* ]]'
run zz-test-repo --kind simple --apply --yes
check "...which it then does: the same folder applies cleanly (0)" 'rc_ok && grep -q "^gh repo create" "$LOG"'
prep --kind simple
STUB_APPLY_RC=3 run zz-test-repo --kind simple --apply --yes
check "baseline failure after create is 3 with recovery text" '[[ $RC == 3 ]] && grep -q "was created before that" <<<"$OUT" && grep -q -- "--apply" <<<"$OUT"'
check "...and the folder keeps its .git: the repository exists" '[[ -d "$FOLDER/.git" ]]'
prep --kind simple
STUB_CHECK_RC=3 run zz-test-repo --kind simple --apply --yes
check "a failing final check is 3" '[[ $RC == 3 ]]'
check "a failing final check gets the recovery text too" 'grep -q "was created before that" <<<"$OUT"'

# ---- the reviewer's findings
prep --kind simple
run zz-test-repo --apply --yes --kind simple
check "apply passes the scopes check with a full token" 'rc_ok'
prep --kind simple
REMOTE_BASE_OVERRIDE="file://$T/nowhere" run zz-test-repo --kind simple --apply --yes
check "a failed push is 3 and the recovery text names the push" '[[ $RC == 3 ]] && grep -q "was created before that" <<<"$OUT" && grep -q "push -u origin main" <<<"$OUT"'
check "the recovery names the folder, which keeps every file and the commit, for the retry" 'grep -q "the folder $FOLDER keeps every file and the commit" <<<"$OUT" && grep -q "push -u origin main" <<<"$OUT" && [[ -f "$FOLDER/README.md" && "$(git -C "$FOLDER" rev-list --count HEAD)" == 1 ]]'
check "no temporary copy is kept any more" '! grep -q "^kept:" <<<"$OUT"'
check "the recovery says nothing about the ruleset first" '! grep -q "apply-repo-baseline.sh.*--apply" <<<"${OUT%%push -u origin main*}"'
check "the retry push authenticates like the real one" 'grep -q "credential.helper=.!gh auth git-credential. push -u origin main" <<<"$OUT"'
check "a failed push still left the secrets shared (they were first)" 'grep -q "secrets/GITLEAKS_LICENSE/repositories/4242" "$LOG"'
check "the recovery text says the secrets are shared before the push" 'grep -q "share the organization secrets (GITLEAKS_LICENSE" <<<"$OUT"'
check "and says how to start over, including the .git" 'grep -q "remove $FOLDER/.git" <<<"$OUT"'

prep --kind simple
STUB_LIST_FAIL=1 run zz-test-repo --kind simple --apply --yes
check "a failed installation list is its own message, not 'not found'" 'grep -q "could not list the organization" <<<"$OUT" && ! grep -q "not found" <<<"$OUT" && [[ $RC == 1 ]]'
check "a failed installation list does not print the recovery text of a crash" '! grep -q "a call failed" <<<"$OUT" && ! grep -q "was created before that" <<<"$OUT"'
prep --kind simple
STUB_NO_SYNC=1 run zz-test-repo --kind simple --apply --yes
check "an App not installed on the org is MANUAL" 'grep -q "MANUAL monte3l-sync: not installed" <<<"$OUT" && [[ $RC == 1 ]]'
run zz-test-repo --kind library
check "library: the manifest key is reported" 'grep -q "must be the package paths" <<<"$OUT"'
run zz-test-repo --help
check "--help prints the header and not the shell options" '[[ $RC == 0 ]] && grep -q "^Exit codes:" <<<"$OUT" && ! grep -q "set -eEuo" <<<"$OUT"'
check "--help names --prepare" 'grep -q "^#   --prepare\|--prepare   creates the folder" <<<"$OUT" || grep -q -- "--prepare" <<<"$OUT"'

# ---- second review
prep --kind simple
STUB_SCOPES="admin:org, repo, workflow" run zz-test-repo --kind simple --apply --yes
check "unquoted scopes (an older gh) are accepted" 'rc_ok'
prep --kind simple
STUB_SCOPES="none" run zz-test-repo --kind simple --apply --yes
check "scopes: none is not a refusal (a fine-grained token lists none)" 'rc_ok'
prep --kind simple
STUB_AUTH_FAIL=1 run zz-test-repo --kind simple --apply --yes
check "a failing gh auth status (another account) does not stop the run" 'rc_ok'
check "no false error line on a normal run" '! grep -q "a call failed" <<<"$OUT"'
run zz-test-repo --kind simple
check "no false error line in plan mode" '! grep -q "a call failed" <<<"$OUT"'

# ---- the first real run's findings
prep --kind simple
run zz-test-repo --kind simple --apply --yes
check "secrets: GITLEAKS_LICENSE is shared with the repo, the release keys are not (they live in its release environment)" 'grep -q "^gh api -X PUT orgs/monte3l/actions/secrets/GITLEAKS_LICENSE/repositories/4242" "$LOG" && ! grep -q "secrets/RELEASE_APP_CLIENT_ID/repositories" "$LOG" && ! grep -q "secrets/RELEASE_APP_PRIVATE_KEY/repositories" "$LOG"'
check "a repo with a kind gets a release environment limited to main, and its two keys are left for a person" 'grep -q "^gh api -X PUT repos/monte3l/zz-test-repo/environments/release" "$LOG" && grep -q "environments/release/deployment-branch-policies -f name=main" "$LOG" && grep -q "MANUAL RELEASE_APP_CLIENT_ID: set it in release" <<<"$OUT" && grep -q "bin/env-secrets.sh set RELEASE_APP_PRIVATE_KEY --repo zz-test-repo --owner monte3l" <<<"$OUT" && [[ $RC == 1 ]]'
check "the release environment is created after the repo and before the Apps" 'awk "/^gh repo create/{a=NR} /environments\/release\/deployment/{b=NR} /^gh api -X PUT user/{c=NR} END{exit !(a<b && b<c)}" "$LOG"'
check "immutable releases are turned on for a repo with a kind" 'grep -q "^gh api -X PUT repos/monte3l/zz-test-repo/immutable-releases" "$LOG"'
check "the verify placeholder is listed for a person" 'grep -q "verify.yml: replace the placeholder step" <<<"$OUT"'
prep
run zz-test-repo --apply --yes
check "no kind: only GITLEAKS_LICENSE is shared, and releases are not touched" 'grep -q "secrets/GITLEAKS_LICENSE" "$LOG" && ! grep -q "RELEASE_APP" "$LOG" && ! grep -q "immutable-releases" "$LOG" && ! grep -q "environments/release" "$LOG"'
prep --kind simple
STUB_SECRET_FAIL=1 run zz-test-repo --kind simple --apply --yes
check "a refused secret share is MANUAL with the command, and exit 1" 'grep -q "MANUAL GITLEAKS_LICENSE" <<<"$OUT" && grep -q "gh api -X PUT orgs/monte3l/actions/secrets/GITLEAKS_LICENSE/repositories/4242" <<<"$OUT" && [[ $RC == 1 ]]'
prep --kind simple
STUB_IMMUTABLE_FAIL=1 run zz-test-repo --kind simple --apply --yes
check "a refused immutable-releases call is MANUAL, and exit 1" 'grep -q "MANUAL immutable releases" <<<"$OUT" && [[ $RC == 1 ]]'
rm -rf "$FOLDER"
run zz-test-repo --kind simple --private
check "private: scorecard and dependency-review are not written" '! grep -q "workflows/scorecard.yml" <<<"$OUT" && ! grep -q "workflows/dependency-review.yml" <<<"$OUT" && grep -q "dependency-review-config.yml" <<<"$OUT"'
run zz-test-repo --kind simple
check "public: scorecard and dependency-review are written" 'grep -q "workflows/scorecard.yml" <<<"$OUT" && grep -q "workflows/dependency-review.yml" <<<"$OUT"'
check "plan lists the secret share and immutable releases" 'grep -q "share the organization secrets" <<<"$OUT" && grep -q "immutable releases" <<<"$OUT"'

# ---- the second real run: Apps and secrets before the push
prep --kind simple
run zz-test-repo --kind simple --apply --yes
check "the Apps and secrets come before the push (the push starts Gitleaks and Release)" 'awk "/^created:/{a=NR} /== Apps ==/{b=NR} /== Secrets and releases ==/{c=NR} /^pushed:/{d=NR} END{exit !(a<b && b<c && c<d)}" <<<"$OUT"'
check "public: the Scorecard first-run alerts are listed" 'grep -q "Scorecard opens alerts on its first run" <<<"$OUT"'
prep --kind simple --private
run zz-test-repo --kind simple --private --apply --yes
check "private: no Scorecard alert line" '! grep -q "Scorecard opens alerts" <<<"$OUT"'
check "private: the repository is created private" 'grep -q "^gh repo create monte3l/zz-test-repo --private" "$LOG"'
rm -rf "$FOLDER"
run zz-test-repo --kind simple
check "plan order: apps and secrets before the push" 'awk "/add the repository to the Apps/{a=NR} /share the organization secrets/{b=NR} /push main/{c=NR} END{exit !(a<b && b<c)}" <<<"$OUT"'

# ---- the docs option
run zz-test-repo --kind simple --docs
check "docs plan lists the docs files" 'miss=0; for f in docs.config.mjs tools/deploy/wrangler.jsonc tools/deploy/package.json .github/workflows/docs.yml .github/workflows/docs-live.yml .github/workflows/environments.yml .node-version .github/environments.json LICENSES/OFL-1.1.txt design/README.md; do grep -q "+ $f" <<<"$OUT" || miss=1; done; [[ $miss == 0 ]]'
check "docs plan says the lockfile and the docs gate are checked before anything is created" 'grep -q "check the deploy lockfile starter with npm ci --dry-run, and run the docs gate" <<<"$OUT" && grep -q "nothing is created if either fails" <<<"$OUT"'
check "docs plan lists the environments (with a kind, the release one too) and the environment secrets" 'grep -q "create the docs-cloudflare env-janitor release environments" <<<"$OUT" && grep -q "set the environment secrets" <<<"$OUT" && for n in CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID JANITOR_APP_CLIENT_ID JANITOR_APP_PRIVATE_KEY; do grep -q "$n" <<<"$OUT" || exit 1; done'
check "docs plan lists the three todos for a person" 'grep -q "dig zz-test-repo.monte3l.com" <<<"$OUT" && grep -q "add .node-version\|.node-version, so a pull request" <<<"$OUT" && grep -q "\"consumers\" in blueprint/design-system.json" <<<"$OUT"'
check "docs plan runs nothing: no npm, no design sync" '! grep -q "^npm\|^design-sync" "$LOG"'
run zz-test-repo --kind simple
check "no docs: no docs files, no Cloudflare secrets" '! grep -q "docs.config.mjs" <<<"$OUT" && ! grep -q "CLOUDFLARE" <<<"$OUT"'

prep --kind simple --docs
check "docs prepare: design vendored at the pinned tag into the project folder" 'grep -q "^design-sync v[0-9]" "$PREP_LOG"'
check "docs prepare: the vendored copy is in the folder, before any git" '[[ -f "$FOLDER/design/tokens.css" && -f "$FOLDER/design/SHA256SUMS" && ! -e "$FOLDER/.git" ]]'
check "docs prepare: nothing is resolved from the network: no npm at all" '! grep -q "^npm" "$PREP_LOG"'
check "docs prepare: the docs gate and the lockfile check wait for --apply" '! grep -q "^gate ran" "$PREP_LOG"'
run zz-test-repo --kind simple --docs --apply --yes
check "docs apply: no npm install runs (nothing is resolved at bootstrap), the lockfile is the reviewed starter" '! grep -q "^npm install" "$LOG"'
check "docs apply: npm ci --dry-run runs inside the deploy directory" 'grep -q "^npm ci --dry-run --ignore-scripts (in .*/tools/deploy)$" "$LOG"'
check "docs apply: the gate ran BEFORE the repository was created" 'awk "/^gate ran/{g=NR} /^gh repo create/{c=NR} END{exit !(g && c && g<c)}" "$LOG"'
check "docs apply: the environment is created after the repo and before the Apps" 'awk "/^gh repo create/{a=NR} /environments\/docs-cloudflare\/deployment/{b=NR} /^gh api -X PUT user/{c=NR} END{exit !(a<b && b<c)}" "$LOG"'
check "docs apply: the environment branch policy is main" 'grep -q "deployment-branch-policies -f name=main" "$LOG"'
check "docs apply: the design is not vendored a second time" '! grep -q "^design-sync" "$LOG"'
check "docs apply: the Cloudflare secrets are NOT shared from the organization" '! grep -q "secrets/CLOUDFLARE_API_TOKEN/repositories" "$LOG" && ! grep -q "secrets/CLOUDFLARE_ACCOUNT_ID/repositories" "$LOG"'
check "docs apply: without a terminal the four values are left for a person, with the command (exit 1)" 'for n in CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID JANITOR_APP_CLIENT_ID JANITOR_APP_PRIVATE_KEY; do grep -q "bin/env-secrets.sh set $n --repo zz-test-repo --owner monte3l" <<<"$OUT" || exit 1; done; ! grep -q "^gh secret set" "$LOG" && [[ $RC == 1 ]]'
# The lock is large: capture it first, because `git show | grep -q` makes git take SIGPIPE when grep exits early,
# and pipefail then calls a successful match a failure.
check "docs apply: the starter lockfile has the repository's name, not PROJECT" 'lock="$(git -C "$T/remotes/monte3l/zz-test-repo.git" show main:tools/deploy/package-lock.json)"; grep -q "\"name\": \"zz-test-repo-deploy-tools\"" <<<"$lock" && ! grep -q PROJECT <<<"$lock"'
check "docs apply: vendored files and the lockfile are in the first commit" 'files="$(remote_files)"; grep -q "^design/tokens.css$" <<<"$files" && grep -q "^tools/deploy/package-lock.json$" <<<"$files" && grep -q "^docs.config.mjs$" <<<"$files"'
check "docs apply: the documents are in the first commit too" 'files="$(remote_files)"; grep -q "^docs/design.md$" <<<"$files" && grep -q "^knowledge/CLAUDE.md$" <<<"$files" && grep -q "^.claude/CLAUDE.md$" <<<"$files"'
check "docs apply: the vendored marker is in the commit" 'git -C "$T/remotes/monte3l/zz-test-repo.git" show main:design/README.md | grep -q "^- \*\*Tier:\*\* vendored$"'
check "docs apply: the site URL and host are filled in" 'git -C "$T/remotes/monte3l/zz-test-repo.git" show main:tools/deploy/wrangler.jsonc | grep -q "zz-test-repo.monte3l.com" && git -C "$T/remotes/monte3l/zz-test-repo.git" show main:docs.config.mjs | grep -q "siteUrl: \"https://zz-test-repo.monte3l.com\""'
check "docs apply: the todos are printed" 'grep -q "dig zz-test-repo.monte3l.com" <<<"$OUT"'

prep --kind simple --docs
STUB_GATE_FAIL=1 run zz-test-repo --kind simple --docs --apply --yes
check "a failing docs gate is 3 and nothing is created" '[[ $RC == 3 ]] && grep -q "docs gate fails" <<<"$OUT" && ! grep -q "^gh repo create" "$LOG" && ! grep -q "was created before that" <<<"$OUT"'
check "...and the .git is gone again, the folder as it was" '[[ ! -e "$FOLDER/.git" && -f "$FOLDER/design/SHA256SUMS" ]]'
prep --kind simple --docs
STUB_ENV_FAIL=1 run zz-test-repo --kind simple --docs --apply --yes
check "a refused environment call is MANUAL and exit 1" 'grep -q "MANUAL docs-cloudflare" <<<"$OUT" && [[ $RC == 1 ]]'
check "a refused environment call shows the reason in the manual step" 'grep -q "MANUAL docs-cloudflare: refused" <<<"$OUT" && grep -q "MANUAL env-janitor: refused" <<<"$OUT"'
prep --kind simple
run zz-test-repo --kind simple --apply --yes
check "no docs: no npm, no design sync, no environment" '! grep -q "^npm\|^design-sync\|docs-cloudflare\|env-janitor" "$LOG" && ! grep -q "^npm" "$PREP_LOG"'
prep --kind simple --docs
rm "$FOLDER/design/SHA256SUMS"
run zz-test-repo --kind simple --docs --apply --yes
check "a docs folder without the vendored design is refused (2)" '[[ $RC == 2 ]] && grep -q "the design is not vendored" <<<"$OUT" && ! grep -q "^gh repo create" "$LOG"'

# ---- the --docs review
run zz-test-repo --kind simple --docs
check "plan header shows docs" 'grep -q "docs: 1" <<<"$OUT"'
check "plan: no DNS warning when dig finds nothing" '! grep -q "Warning: dig reports" <<<"$OUT"'
STUB_DIG=1 run zz-test-repo --kind simple --docs
check "plan: a DNS record for the host is a warning" 'grep -q "Warning: dig reports a record for zz-test-repo.monte3l.com" <<<"$OUT" && [[ $RC == 0 ]]'
run zz-test-repo --kind simple
check "no docs: dig is not run" '! grep -q "^dig" "$LOG"'
prep --kind simple --docs
STUB_GH_OLD=1 run zz-test-repo --kind simple --docs --apply --yes
check "an old gh is refused before anything is created (2)" '[[ $RC == 2 ]] && grep -q "gh is too old for --docs" <<<"$OUT" && ! grep -q "^gh repo create" "$LOG"'
STUB_GH_OLD=1 run zz-test-repo --kind simple --docs
check "plan does not need the newer gh" '[[ $RC == 0 ]]'
prep --kind simple
STUB_GH_OLD=1 run zz-test-repo --kind simple --apply --yes
check "without --docs the gh version is not asked" '! grep -q "release verify" "$LOG"'

prep --kind simple --docs
run zz-test-repo --kind simple --docs --apply --yes
check "the design sync hook prints a warning when it is used (at prepare)" 'grep -q "warning: NEW_REPO_DESIGN_SYNC is set" <<<"$PREP_OUT"'
check "the environment is made from a JSON body (real booleans), not -f strings" 'grep -q "^gh api -X PUT repos/monte3l/zz-test-repo/environments/docs-cloudflare --input -" "$LOG" && ! grep -q "deployment_branch_policy\[" "$LOG"'
check "docs: the env-janitor environment is created, limited to main, and its secrets are not shared from the organization" 'grep -q "^gh api -X PUT repos/monte3l/zz-test-repo/environments/env-janitor --input -" "$LOG" && grep -q "environments/env-janitor/deployment-branch-policies -f name=main" "$LOG" && ! grep -q "secrets/JANITOR_APP_CLIENT_ID/repositories" "$LOG" && ! grep -q "secrets/JANITOR_APP_PRIVATE_KEY/repositories" "$LOG"'
check "docs: the dig todo says it is for before the first deploy" 'grep -q "should return nothing before the first deploy" <<<"$OUT"'

# the real clone path: the TAG is fetched by its full ref, never a branch of the same name. It runs at --prepare.
mkdir -p "$T/mk" && rm -rf "$T/mk/d" "$T/remotes/monte3l/m3l-design.git" && git init -q "$T/mk/d" && (
  cd "$T/mk/d" && mkdir -p bin && cat > bin/sync-design.sh <<'SYNC'
#!/usr/bin/env bash
echo "TAGGED-SYNC $*" >> "$LOG"
mkdir -p "$2/design/source/docs-kit"
echo "/* tokens */" > "$2/design/tokens.css"
printf 'process.exit(0);\n' > "$2/design/source/docs-kit/build.mjs"
SYNC
  git add bin && git commit -q -s -m "the release" && git tag "$(jq -r .version "$T/repo/blueprint/design-system.json")"
  sed -i.bak 's/TAGGED-SYNC/BRANCH-SYNC-ATTACK/' bin/sync-design.sh && rm -f bin/sync-design.sh.bak && git commit -q -s -a -m "attacker branch" && git branch "$(jq -r .version "$T/repo/blueprint/design-system.json")" ) \
  && git clone -q --bare "$T/mk/d" "$T/remotes/monte3l/m3l-design.git"
rm -rf "$FOLDER"; reset_remote
DESIGN_SYNC_OVERRIDE='' run zz-test-repo --kind simple --docs --prepare
check "real path: the tagged sync-design.sh ran, at --prepare" 'grep -q "^TAGGED-SYNC v[0-9]" "$LOG"'
check "real path: a branch named like the tag was NOT run" '! grep -q "BRANCH-SYNC-ATTACK" "$LOG"'
check "real path: no hook warning" '! grep -q "NEW_REPO_DESIGN_SYNC is set" <<<"$OUT"'

# ---- the third real run: the lockfile
prep --kind simple --docs
run zz-test-repo --kind simple --docs --apply --yes
check "docs apply: npm ci --dry-run validated the lockfile before anything was created" 'awk "/^npm ci --dry-run/{n=NR} /^gh repo create/{c=NR} END{exit !(n && c && n<c)}" "$LOG"'
prep --kind simple --docs
STUB_NPM_CI_FAIL=1 run zz-test-repo --kind simple --docs --apply --yes
check "a lockfile npm ci refuses is refused (3), nothing created" '[[ $RC == 3 ]] && grep -q "npm ci refuses the deploy lockfile" <<<"$OUT" && ! grep -q "^gh repo create" "$LOG"'
check "...and the .git is gone again" '[[ ! -e "$FOLDER/.git" ]]'

# ---- the cleanup dry run (found by the third real run)
run zz-test-repo --kind simple --docs
check "docs plan lists the cleanup dry run" 'grep -q "dispatch environments.yml once, a dry run" <<<"$OUT"'
run zz-test-repo --kind simple
check "no docs: no cleanup dispatch in the plan" '! grep -q "dispatch environments.yml" <<<"$OUT"'
prep --kind simple --docs
run zz-test-repo --kind simple --docs --apply --yes
check "docs apply: environments.yml is dispatched and its success is shown" 'grep -q "^gh workflow run environments.yml -R monte3l/zz-test-repo" "$LOG" && grep -q "OK     environments.yml: success" <<<"$OUT"'
check "docs apply: the dispatch comes after the baseline apply and before the check" 'awk "/^baseline .* --apply/{a=NR} /^gh workflow run environments.yml/{d=NR} /^baseline .* --check/{c=NR} END{exit !(a<d && d<c)}" "$LOG"'
prep --kind simple
run zz-test-repo --kind simple --apply --yes
check "no docs: nothing is dispatched" '! grep -q "workflow run" "$LOG"'
prep --kind simple --docs
STUB_JANITOR_FAIL=1 run zz-test-repo --kind simple --docs --apply --yes
check "a red cleanup run is a manual step with the state, exit 1" 'grep -q "MANUAL environments.yml: completed failure" <<<"$OUT" && [[ $RC == 1 ]]'
prep --kind simple --docs
STUB_DISPATCH_FAIL=1 run zz-test-repo --kind simple --docs --apply --yes
check "a refused dispatch is a manual step, exit 1" 'grep -q "MANUAL environments.yml: not started" <<<"$OUT" && [[ $RC == 1 ]]'
prep --kind simple --docs
STUB_NO_RUN=1 run zz-test-repo --kind simple --docs --apply --yes
check "a run that never appears is a manual step, exit 1" 'grep -q "MANUAL environments.yml: not started" <<<"$OUT" && [[ $RC == 1 ]]'
prep --kind simple --docs
STUB_JANITOR_PENDING=1 run zz-test-repo --kind simple --docs --apply --yes
check "a run that never completes is bounded and is a manual step" 'grep -q "MANUAL environments.yml" <<<"$OUT" && [[ $RC == 1 ]]'

printf '\n%s passed, %s failed\n' "$pass" "$failn"
[[ $failn == 0 ]]
