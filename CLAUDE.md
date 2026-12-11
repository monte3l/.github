# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

The `monte3l` organization's `.github` repository. It has no package manager. It is data GitHub reads directly, the scripts that check and apply it, the tests for those scripts in `tests/`, and the source of the org docs site (monte3l.com), which the vendored m3l-design docs kit builds. Changes here reach other repositories, so think in terms of blast radius:

- **Root community files** (`CODE_OF_CONDUCT.md`, `CONTRIBUTING.md`, `SECURITY.md`, `SUPPORT.md`) and **`.github/ISSUE_TEMPLATE/` + `.github/pull_request_template.md` + `.github/PULL_REQUEST_TEMPLATE/`** are *live defaults* for every org repo lacking its own copy — a merge here changes them everywhere at once. Wording in these files is written for *other* repositories (e.g. "usually `pnpm verify`"), not this one.
- **`profile/README.md`** is the org's public profile page.
- **`workflow-templates/`** — each `<name>.yml` needs a matching `<name>.properties.json` (name, description, icon, categories) to appear under *Actions → New workflow*. Templates use `$default-branch`, which GitHub substitutes at copy time — keep it, don't hardcode `main`. Already-copied workflows in other repos are *not* updated by edits here.
- **`blueprint/` + `bin/apply-repo-baseline.sh`** — settings GitHub never inherits (rulesets, merge settings, Actions policy, security features, labels), as JSON data, and a script that diffs a repo against them and optionally applies them. `LICENSE`, `CODEOWNERS` and `dependabot.yml` are never inherited either; each repo keeps its own.
- **`design/README.md`** — this repo's marker that it follows m3l-design (vendored tier: `design/source/`, `tokens.css` and `SHA256SUMS` are a verbatim copy, replaced only by `sync-design.sh`, which lives in the `m3l-design` checkout, not in this repo; never hand-edit them). `blueprint/design-system.json` pins the release tag (`vX.Y.Z`) every org repo should record; the script only **reports** a missing or stale marker, since adopting is a commit in that repo.

## Docs site

The org site (monte3l.com) is built from this repo by the docs kit in `design/source/docs-kit/` (`docs.config.mjs` is its config). Its home page is `profile/README.md`. Two generators in `bin/site/` render the workflow-template catalog and the baseline-check catalog from `workflow-templates/` and `bin/apply-repo-baseline.sh`, and `bin/doc-parity.mjs` fails the build when documentation and code disagree: the blueprint README's "Repository standard" table against the script's item labels (`bin/lib/baseline-items.mjs` is the one parser), every template against its `.properties.json`, `design-system.json` against `design/README.md`, and `blueprint/projects.json` against the profile README's project table.

- **A new baseline item** is one `report_file`/`report_workflow` line, or an `INLINE_ITEMS` entry in `bin/lib/baseline-items.mjs` if it prints its own OK/DRIFT line, plus a row in the README table with its label in the "Reported as" column. The parity check fails until both exist.
- **A new project** goes in `blueprint/projects.json` (site, card line, description, topics) and in `profile/README.md`'s table, whose row is the description plus a full stop and the site link. `bin/doc-parity.mjs` enforces the wording standard in `blueprint/README.md` under "Descriptions".
- **A new `.md` file** must be added to `pages` or `exclude` (with a reason) in `docs.config.mjs`.
- **The site also publishes for agents.** `docs.config.mjs` sets `llms` and `sitemap`, so the build writes `llms.txt`, `llms-full.txt`, `sitemap.xml` and a `.md` copy of every page. Give a new page a one-line `summary`. A generator returns `summary` and `markdown` for its page, so the copy is a real table and not a link to HTML (`bin/site/*.mjs` do). `--check` fails on a copy with a link it cannot follow.
- **`knowledge/` is an LLM-maintained wiki** (Karpathy's pattern): source cards in `knowledge/raw/` (excluded from the site), interpreting pages in `knowledge/wiki/`, an index, an append-only log, and the schema in `knowledge/CLAUDE.md`, which you read before touching it. `bin/knowledge-parity.mjs` (part of `--check`) enforces frontmatter, existing sources, the index, `pages` entries and log order. A new wiki page needs a `pages` entry with `out` `knowledge/<slug>.html`. The repository is public, so nothing private goes in. Run `/knowledge` to ingest, query, lint or check claims. The claim check is a committed Claude Code workflow (`.claude/workflows/knowledge-claims.js`) fed by `bin/knowledge-claims.mjs`: it judges each claim against the card it cites, edits nothing, and its result is `knowledge/claims-check.json`, counts only.
- The deploy and smoke wiring is `.github/workflows/docs.yml` and `docs-live.yml`, copied from `workflow-templates/`. The Cloudflare setup is `blueprint/docs-site.md`. Pushing to `main` deploys, so the first deploy waits for the `docs-cloudflare` environment to exist.

## Commands

```sh
bin/apply-repo-baseline.sh monte3l/REPO             # read-only, exit 1 on drift, 3 if a call failed
bin/org-audit.sh [--repos a,b]                      # the same over every repo, as one report (read-only); --public prints counts only
bin/apply-repo-baseline.sh monte3l/REPO --dry-run   # also prints the gh api call per drifted item
bin/apply-repo-baseline.sh monte3l/REPO --apply     # mutates the repository — confirm with the user first
node bin/managed-hook.mjs --write                   # re-embed the hooks in blueprint/claude/hooks/ in managed-settings.json (--check is part of the docs check)
node --test --test-timeout=120000 "tests/*.test.mjs" # the tests: parity gates, the template classifier, and new-repo.sh against stubs (about a minute). The timeout turns a stuck test into a named failure; Node's default is none
bin/new-repo.sh NAME [--kind K] [--claude] [--private] [--docs] [--prepare | --apply [--yes]]   # plan by default (reads the project folder if it exists); --prepare creates the folder locally; --apply refuses while a gated document holds a placeholder, then creates a repository and changes org settings — confirm first
node bin/bootstrap-render.mjs NAME --scan DIR [same options]   # read-only: which gated documents in DIR still hold a placeholder, and which files it lacks
```

A test run that looks stuck may only be slow, because the sandbox hides other processes: send long output to a log file (`node --test --test-timeout=120000 "tests/*.test.mjs" > "${TMPDIR:-/tmp}/tests.log" 2>&1`) and read its tail to see progress, and let `--test-timeout` turn a real hang into a named failure.

Needs `gh` (repo admin) and `jq`. Validate edits with `bash -n bin/apply-repo-baseline.sh`, `jq . <file>` on each blueprint JSON, `shellcheck`/`actionlint` if available (not installed by default), `node --test --test-timeout=120000 "tests/*.test.mjs"` for the tests, and `node design/source/docs-kit/build.mjs --check` for the site and its parity checks (Node 26, `.node-version`; CI also runs both on the Maintenance lines, `lts/-1` and `lts/-2`). A change to a script under `bin/` or a parity module needs its case in `tests/`: a test that was only ever run by hand is not a test, and the real runs found bugs (a corrupt lockfile, a branch taken over a tag) that stubs cannot, so a bug found that way gets a test for its cause.

## Blueprint script internals

The detail for `bin/apply-repo-baseline.sh`, `org-audit`, `settle`/`pick`/`skip`/`report_*`, exit codes, rulesets, Node LTS lanes, the env-janitor items and the required check names is in `.claude/rules/blueprint-internals.md`, which loads when you work in `bin/`, `blueprint/`, `tests/` or the workflow files. Two rules hold everywhere: this repository is public, so logs, issues and summaries hold counts only and never per-repository drift; and exit code 1 means drift only, 3 a failed call.

## Claude Code harness

The per-file list of hooks, agents, skills and workflows under `.claude/` is in `.claude/rules/harness.md`, which loads when you work under `.claude/`. What matters in every session:

- Work in a worktree off `origin/main`: `guard-shared-checkout.mjs` blocks edits, `git commit` and new branches in the main checkout (`EnterWorktree`, or `bin/wt.sh REPO BRANCH` for a sibling repository).
- `guard-protected-paths.mjs` blocks edits to `design/source/**`, `design/tokens.css`, `design/SHA256SUMS` and `_site/`; re-sync with `sync-design.sh` instead.
- `.claude/settings.json` asks before outward actions (`gh workflow run`, `gh pr merge`, `gh api` writes, `gh repo create|delete`, `bin/new-repo.sh --apply`).
- Run the `template-invariants-reviewer` agent before a PR touching templates, blueprint, design or workflows.

## Conventions

- Every `uses:` in workflow templates is pinned to a full commit SHA with a `# vX` comment (the blueprint enforces SHA pinning, so an unpinned action would fail in adopting repos). `actions/checkout` always gets `persist-credentials: false`. `.github/dependabot.yml` tracks those pins through a second `github-actions` entry with `directory: /workflow-templates` (Dependabot reads a non-root directory directly, one level, `*.yml`; this is source-level behavior, not documented by GitHub). Both entries use a 7-day `cooldown`. If a scheduled run never opens a PR for a stale template pin, the entry doesn't work: fall back to Renovate scoped to that folder. A bump only changes what newly adopting repos copy, but review `claude.yml` bumps closely, and note that `m3l-groundwork` keeps its own copies that these PRs do not touch.
- Workflows start with top-level `permissions: {}` (or `read-all`/`contents: read`) and grant per job; each has `concurrency` and `timeout-minutes`.
- `claude.yml` gates every trigger on `author_association` ∈ OWNER/MEMBER/COLLABORATOR — never relax this; on public repos it is the only thing stopping outsiders from triggering a write-scoped job holding the API secret. `use_commit_signing: true` exists because the `main` ruleset requires signed commits.
- **Org automation** (pinned tool versions and `blueprint/pins.json`, `blueprint/upstream.json`, the embedded managed-settings hook, `freshness.yml`, template and starter sync, `blueprint/bootstrap.json`, `bestpractices-sync.yml`) is in `.claude/rules/org-automation.md`, which loads with `bin/`, `blueprint/`, `workflow-templates/`, the workflows and `tests/`. Never bump a `reviewed` date or accept an upstream change to clear a report.
- Commits: Conventional Commits, `git commit -s` (DCO sign-off), and signed. Prose style across docs: short, plain sentences explaining **why**, tables for file/option listings, GitHub `> [!WARNING]`-style callouts.
- **Working with Claude Code** (`blueprint/README.md`, "Working conventions"): org policy, not Anthropic guidance. Create and edit skills through `/skill-creator`, and verify a fact against the official source before acting on it, citing the page or saying none exists.
- **Shell** (`blueprint/README.md`, "Working conventions"): read a list into a variable before looping, never `done < <(gh ...)` under the ERR trap, because a failed call then reads as "nothing to do" (`tests/shell-process-substitution.test.mjs` is a ratchet: a script may not gain a site). In the Bash commands you run yourself, the shell is zsh on macOS and an unquoted `$var` is not word-split: use an array, `${=var}`, or write the arguments out. Quote a glob (`--include='*.ts'`) and any URL with a `?`, use `sed -i ''` or the `Edit` tool, and keep each call short: a worktree session refuses a `for` loop, `cd DIR;` or heredoc next to `git`, and a foreground `sleep` is blocked (`gh pr checks N --watch` instead). Run `gh` as its own Bash call and filter with `--jq`: `gh *` is excluded from the sandbox only when it covers the whole call, so `gh … | head` stays sandboxed and fails TLS on macOS (`guard-shell-portability` blocks it). The table is in "Bash commands that Claude Code runs".
- **m3l-design** is a standing rule for every `monte3l` repo: markdown uses bold (not italics), GitHub alerts matched to severity (max two in a row), plain sentences and tables for tabular data. Copy-based from a published `monte3l/m3l-design` release (`bin/sync-design.sh vX.Y.Z` in the `m3l-design` checkout), never a live dependency. When `blueprint/design-system.json`'s version changes, re-sync `design/` (`sync-design.sh vX.Y.Z <this repo>`, run from that checkout) in the same commit (`design-resync.yml` opens that pull request when `m3l-design` publishes a release, and the matching ones in the repositories listed under `consumers`), which also rewrites the version in `design/README.md`; the parity check compares the two. The org standard (content vs vendored tier) is in `blueprint/README.md`'s "Design system" section.
- The blueprint's rationale/checklist lives in `m3l-groundwork`'s `docs/github-blueprint.md`; keep `blueprint/README.md`'s file table in sync when changing blueprint JSON.
