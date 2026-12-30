---
name: triaging-ci
description: >-
  Diagnose a CI failure via gh CLI: resolve the failing run, fetch logs, map the
  failure to its pipeline step, report root cause plus the exact local repro
  command, and present 3-5 fix options. Use for /triaging-ci, "why did CI fail",
  "CI is failing", "the build is red", "find the root cause of a failing
  build", "debug the CI run", or a specific run ID/URL. GitHub stance: gh CLI.
---

Diagnose why a GitHub Actions CI run failed by fetching its logs via `gh` and
mapping the failure back to the specific pipeline step and root cause, then
present 3–5 solution options for the user to choose from. This skill does not
apply fixes — it ends with options, not actions.

## Steps

### 1 — Resolve the run

If the user provided an explicit run ID or URL, extract the numeric ID from it.

Otherwise, find the most recent failed run on the current branch:

```bash
gh run list --branch $(git rev-parse --abbrev-ref HEAD) \
  --limit 5 \
  --json databaseId,status,conclusion,name,createdAt
```

Pick the most recent entry whose `conclusion` is `"failure"`.

If no failed run exists on the current branch (empty result or all passing), widen
the search to the 10 most recent runs across all branches:

```bash
gh run list --limit 10 \
  --json databaseId,status,conclusion,name,headBranch,createdAt
```

If a failed run exists in the broader search, proceed with that run and note the
branch it came from. If no failed run exists anywhere in the recent history, report
that clearly and stop — there is nothing to triage.

**Zero runs at all (not even queued) is a different problem from a failed
run** — a dropped webhook event, not a code failure. If a push landed but no
run was ever created for its head SHA, first confirm it isn't isolated to
this push — check whether a different, unrelated PR pushed around the same
time shows the identical gap. If so, it's likely a one-off delivery drop,
not a repo config problem; a safe, reversible fix is an empty-commit push
(`git commit --allow-empty -m "chore: retrigger CI"`) to fire a fresh event,
rather than auditing Actions permissions or workflow triggers.

### 2 — Fetch the failing job logs

Pull only the logs from steps that failed:

```bash
gh run view <id> --log-failed
```

If that command returns nothing (the run was cancelled, or all steps are
technically "successful" but a post-step failed), fall back to the full log:

```bash
gh run view <id> --log
```

Do not reproduce the entire log output — find and keep only the region around
the first failure, typically the last 50–100 lines before the run aborted.

### 3 — Map to the pipeline step

The failing job name says which check broke. Reproduce it locally with the
matching command:

| Job (check name) | Workflow | Local reproduction |
| --- | --- | --- |
| `verify` | `verify.yml` | Only reports that one of the three jobs below did not succeed. Triage that job |
| `Checks` | `verify.yml` | `node bin/check.mjs`; `node --test --test-timeout=120000 "tests/*.test.mjs"`; `git ls-files -z 'bin/*.sh' 'tests/*.sh' \| xargs -0 shellcheck`; `git ls-files -z 'bin/*.mjs' \| xargs -0 -n1 node --check`; `find blueprint workflow-templates -name '*.json' -print0 \| xargs -0 -n1 jq empty`; `actionlint .github/workflows/*.yml workflow-templates/*.yml` (the log shows which step failed) |
| `Verify (Node 24, previous LTS)`, `Verify (Node 22, Maintenance LTS)` | `verify.yml` | `node bin/check.mjs` and the tests, on that Node version. If `Checks` passed, look for a feature the older line lacks |
| `Commit lint` | `commit-lint.yml` | `git log --no-merges --format=%s origin/main..HEAD`: every subject, and the pull request title, must be a Conventional Commit |
| `DCO sign-off` | `dco.yml` | `git log --format='%h %ae %(trailers:key=Signed-off-by)' origin/main..HEAD`: every non-merge commit needs a `Signed-off-by` matching its author or committer email (fix with `git rebase --signoff origin/main`) |
| `Secret scan` | `secret-scan.yml` | `betterleaks git . --config .betterleaks.toml --redact --revision=origin/main..HEAD` |
| `Gitleaks` | `gitleaks.yml` | `gitleaks detect --config .gitleaks.toml` (not a required check) |
| `Dependency Review` | `dependency-review.yml` | no local run; read the action's summary for the package and license it names |
| `REUSE` | `reuse.yml` | `reuse lint` |
| `actionlint`, `zizmor` | `workflow-lint.yml` | `actionlint .github/workflows/*.yml`; `zizmor --offline .github/workflows` |
| `Scorecard analysis`, `CodeQL` | `scorecard.yml`, GitHub's default setup | no local run; read the alert in the Security tab |

If the failing job is not in the table, read its workflow file and run the
failing step's `run:` command directly.

### 4 — Report the diagnosis

Output a concise structured report — no prose padding:

```
## CI Triage — Run #<id>

**Failed step:** <step name>
**Reproduce locally:** <exact command, e.g. `shellcheck bin/apply-repo-baseline.sh`>
**Root cause:** <one sentence>
**Error excerpt:**
<quoted lines from the log — enough to identify the file/rule/test>
**Assessment:** <Real failure | Likely flake — explain why>
```

A "likely flake" is a transient runner issue: network timeout downloading
dependencies, OOM on a large test run, a GitHub-side runner error, or a retry
that would probably pass. Everything else is a real failure requiring a code fix.

### 5 — Present solution options

After the diagnosis, present 3–5 solution options in a separate
`## Solution Options` section so the diagnosis stays readable on its own. For
each option include: a one-line description, the exact command or change
needed, and the main tradeoff. Do not apply any fix — leave the choice to the
user.

If triaging several failed runs in one pass, write the per-run reports to a
file and keep the chat reply to a short summary table — don't paste every
report inline.
