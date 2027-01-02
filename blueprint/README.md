# Repository blueprint

The GitHub-side settings a new `monte3l` repository should have, as data plus
one script that compares a repository with it and can bring it in line.

A template repository cannot carry these: GitHub copies files and branches
only, not rulesets, Actions policy, security features, labels or merge
settings. The reasoning and the full checklist are in
[`docs/github-blueprint.md`](https://github.com/monte3l/m3l-groundwork/blob/main/docs/github-blueprint.md)
in `m3l-groundwork`.

## Files

| File                     | What it holds                                                                                              |
| ------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `rulesets/main-branch.json` | The `main` ruleset, taken from `m3l-groundwork`: signed commits, no force-push or delete, PRs with one approval (and approval of the last push) and resolved threads, a merge queue that squashes and tests each pull request on top of `main` (so a branch need not be up to date itself) and drops an entry whose checks have not reported after 20 minutes (a run that never starts, as in an Actions outage, would otherwise hold the queue for an hour; the slowest merge queue run across the org took 11 minutes as of 2026-12-08), `verify`, `Dependency Review`, `Secret scan`, `DCO sign-off` and `Commit lint` required, and code-scanning merge protection for `CodeQL` (a pull request with a new alert of error severity or high or critical security severity cannot merge; GitHub does not apply this to a Dependabot pull request that default setup analyzes) instead of a required check, because CodeQL default setup never reports in the merge queue |
| `extra-required-checks.json` | The checks one repository's `main` ruleset requires on top of the shared ones, keyed by repository and check name, each with its reason. The script adds them, after the shared checks, to that repository's ruleset only, so `--apply` keeps them. Each is the job name of a GitHub Actions workflow that listens to `merge_group` |
| `rulesets/tags.json`     | Tags cannot be moved or deleted; creating one stays allowed so releases can tag                            |
| `repo-settings.json`     | Merge settings: merge commit and squash allowed, rebase off, auto-merge allowed (the Dependabot auto-merge workflow turns it on), delete head branches after merge |
| `actions.json`           | Read-only workflow token, workflows cannot approve PRs, approve fork PR runs for all outside contributors, SHA pinning required, and the org's allowed actions (`allowed_actions`, the shape of `orgs/monte3l/actions/permissions/selected-actions`). The script applies the first four; an owner sets the allowed actions by hand, and `tests/actions-allowlist.test.mjs` fails when a workflow or template uses an action they do not allow |
| `labels.json`            | Labels that Dependabot, the baseline's scheduled audit and the PR labeler apply, coloured with m3l-design's primitives: status colours for `dependencies`, `major-update` (a major Dependabot update held for a person, see [Dependabot auto-merge](#dependabot-auto-merge)), `security`, `freshness` and `accepted`, the brand colour for the four shared `area:*` labels. `freshness` marks every issue a scheduled check opens, so one search (`gh search issues --owner monte3l --state open --label freshness`) lists what is waiting across the organization; `org-audit.yml` prints only the counts, because this repository is public. Labels are create-only, so existing repositories keep their old colours |
| `design-system.json`     | The m3l-design release tag (`vX.Y.Z`) every repository should record in `design/README.md`, and `consumers`, the repositories `design-resync.yml` opens re-sync pull requests in. The tag is checked by the script, never applied. See [Design system](#design-system) |
| `node.json`              | The Node line `.node-version` pins (`active`, the Active LTS) and each Maintenance line with its end-of-life date. The script checks the pin and a CI lane per line that has not reached its end of life, never applies them. See [Node LTS policy](#node-lts-policy) |
| `release.json`           | The shared release workflows the script looks for in each repository's workflows (`workflow` is prepare, `finalize` lists the files that end a release), and the repositories exempt from releasing, each with its reason. Checked by the script, never applied. See [Releases](#releases) |
| `dependabot-exemptions.json` | The lockfile folders a repository leaves out of `dependabot.yml` on purpose, each with its reason, keyed by repository and folder. The `Dependabot: lockfile folders` item reads it. A folder that is not here and has no `npm` entry is drift |
| `docs-keep.json`         | The documentation each repository keeps on GitHub, each pattern with its reason, the Markdown that is not documentation, and the files on their way to the private space. The `docs: keep list` item reads it through `../bin/lib/docs-keep.mjs`. A Markdown file it does not name is drift. See [Docs keep list](#docs-keep-list) |
| `projects.json`          | Every monte3l repository: its docs-site URL (`site`, left out for a repository without one), card line, description and topics, and `roadmap`, the path of its ROADMAP when that is not `ROADMAP.md` (the Project README links it). `profile/README.md`'s table and each repository's GitHub description and topics are checked against it. The card line was the org site's project card; it is still held to the wording rules until its future is decided. See [Descriptions](#descriptions) |
| `openssf.json`           | The OpenSSF Best Practices level every public repository should reach (`minimum`: a metal level and a Baseline level), and the repositories exempt from it, each with its reason. Checked by the script, never applied |
| `pins.json`              | The tool versions pinned by hand because Dependabot does not read them (`BETTERLEAKS_VERSION`, the actionlint image, zizmor): the version, the upstream repository, the text each listed file must contain, and for Betterleaks, which is a downloaded archive, its `sha256`. `bin/pin-parity.mjs` checks every copy offline, and `.github/workflows/freshness.yml` reports a stale pin weekly. Never applied by the script |
| `upstream.json`          | The upstream sources the organization follows (the OpenSSF Scorecard checks and releases, the OpenSSF Baseline, the OpenSSF Best Practices criteria, the REUSE specification, the registry of Anthropic's Claude cookbooks) and the value of each that a person last reviewed. `bin/upstream-watch.sh` compares them weekly and `.github/workflows/freshness.yml` reports a change in one issue. Never applied by the script. See [Keeping the standard current](#keeping-the-standard-current) |
| `sync.json`              | How the template sync treats each workflow template and each verbatim starter (`managed` or `unmanaged`), the paths a starter may be kept at, the optional blocks a repository takes (its flags, none today), and which repositories are consumers, with the paths where one keeps a file elsewhere. `bin/sync-parity.mjs` checks it against `workflow-templates/`, `files/`, `bootstrap.json` and `projects.json`. Never applied by the script. See [Workflow template sync](#workflow-template-sync) |
| `bootstrap.json`         | What a new repository starts with: the starter files, the workflow templates, the optional parts (`--kind`, Claude) and where each is written. Never applied by the script. `bin/bootstrap-parity.mjs` fails `bin/check.mjs` if a starter or template is neither listed nor excluded with a reason, or if an entry points at a missing file, writes a path twice or outside the repository, or has a key or condition nobody defined |
| `org.json`               | The organization's display name, description and website. Never applied or checked by the script, because it is an org setting. An Owner sets it, see [Descriptions](#descriptions) |
| `tracking.md`            | Where a project records bugs, gaps, limits, unverified claims, decisions and planned work, with which tool, and the one-time org setup. See [Tracking work](tracking.md) |
| `claude-md-reference.md` | What a repository's `.claude/CLAUDE.md` is written and audited against: each section with when it earns its lines, and how Claude Code loads the file. A reference, never copied into a repository. Its guidance is in HTML comments, so read it as code. See [CLAUDE.md reference](claude-md-reference.md) |
| `claude-code-prompt-reference.md` | What a structured prompt for Claude Code is written against: when XML tags are worth using, what each tag is for, and the profile a brief follows. A reference, never copied into a repository. See [Claude Code prompt reference](claude-code-prompt-reference.md) |
| `work-items.md`          | How an item in the private tracker is written: the fields, the six description parts, one template per issue type, and the style. See [Work items](work-items.md) |
| `new-project.md`         | The scaffolding phase of a new project, with its commands in the order they run: the registration pull request, the local folder, `bin/new-repo.sh` and the follow-up pull request. See [Starting a new project](new-project.md) |
| `issue-types.json`       | The organization's six issue types (Bug, Feature, Task, Gap, Debt, Verify). A record: issue types are an org setting, so nothing applies it |
| `../.github/workflows/bestpractices-sync.yml`, `../bin/bestpractices-sync.mjs`, `../bin/lib/bestpractices.mjs`, `../bin/bestpractices-sync-pr.sh` | The daily run that keeps each registered project's `.bestpractices.json` and its bestpractices.dev answers in step. It publishes counts only. See [OpenSSF Best Practices sync](#openssf-best-practices-sync) |
| `files/`                 | Starting points for files a repository commits itself: `betterleaks.toml`, `gitattributes`, `editorconfig`, `REUSE.toml`, `dependency-review-config.yml`, `SECURITY.md` (a starting point with placeholders) and `CODEOWNERS`, `environments.json` (the environment cleanup policy, see [Environment cleanup](#environment-cleanup); not bootstrapped), `policies.yml` and `scancode-config.yml` (the ScanCode license policy and ignored paths), `dependabot.yml`, `labeler.yml`, `guard-shared-checkout.mjs` (the worktree guard, see [Worktree guard](#worktree-guard)), `require-signoff.sh` (the sign-off guard, see [Sign-off guard](#sign-off-guard)), `working-tracker-items.md` (the `working-tracker-items` Claude Code skill, see [Starters](#starters)), `check-plugin-metadata.mjs` (a plugin repository's manifest parity check, see [Claude Code plugins](#claude-code-plugins); not bootstrapped), a `README.md` skeleton, `ROADMAP.md` (the roadmap starter), `design.md` (the project brief), `claude-md` (the `.claude/CLAUDE.md` starter, stored under another name so Claude Code does not load it here), `sandbox-tests.md` (the test rules for `.claude/rules/`, see [Sandbox prerequisites](#sandbox-prerequisites)) and `claude-settings.json` (the `.claude/settings.json` that wires the two org hooks; see [The documents a person writes first](#the-documents-a-person-writes-first)), and `release-please/` (the release configuration starters). The script only checks that the repository has the matching file, and does not check the README at all |
| `environments.example.json` | An example `npm-publish` environment. Not applied by the script: it needs real reviewer ids            |
| `env-secrets.json`       | The names of the secrets that live in a GitHub environment instead of the organization: `environments` for the ones several repositories have, `scoped` for the ones in a single repository. It holds no values. `bin/env-secrets.sh` sets and checks them, and the baseline script only reports a missing one, in the `env-janitor`, `release` and `docs-cloudflare` environments |
| `claude/managed-settings.json` | The Claude Code policy for the whole Claude Team organization, pasted into the admin console by an Owner. Never applied by the script. Its `hooks` block is generated from `claude/hooks/` by `bin/managed-hook.mjs`. See [Claude Code managed settings](#claude-code-managed-settings) |
| `claude/hooks/guard-git-options.mjs`, `claude/hooks/guard-repo-scope.mjs`, `../bin/managed-hook.mjs` | The sources of the two managed hooks (git options, and keeping writes inside a repository), and the script that embeds them in `claude/managed-settings.json` (`--write`) or checks that the embedded copies are the sources (`--check`, part of `bin/check.mjs`). Edit the sources, never the embedded commands. See [Claude Code managed settings](#claude-code-managed-settings) |
| `../bin/new-repo.sh`, `../bin/bootstrap-render.mjs` | Creates a repository that starts out following this blueprint. See [New repository](#new-repository) |
| `../.github/workflows/template-sync.yml`, `../bin/template-sync-pr.sh` | Opens the pull requests that refresh stale workflow copies. See [Refreshing stale copies](#refreshing-stale-copies) |
| `../.github/workflows/org-audit.yml`, `../bin/org-audit.sh` | The weekly read-only run of the script over every repository, reported in one tracking issue. See [Org audit](#org-audit) |
| `../workflow-templates/environments.yml` | The weekly `env-janitor` cleanup workflow. See [Environment cleanup](#environment-cleanup) |
| `../workflow-templates/release.yml`, `commit-lint.yml` | The release caller and the Conventional Commits check. The shared workflows they call are `../.github/workflows/release-prepare.yml`, `release-finalize.yml` and `release-publish.yml`. See [Releases](#releases) |
| `../workflow-templates/release-queue.yml` | The caller that cancels older `Release` runs still waiting at `Prepare`, through `../.github/workflows/cancel-waiting-releases.yml`. See [A run waiting for an approval](#a-run-waiting-for-an-approval) |

`integration_id` values in the `main` ruleset are GitHub's own apps (15368 is
GitHub Actions), so they are the same in every organization. CodeQL is not a
required check (code scanning's app, 57789): the `code_scanning` rule gates it.

## Use

```sh
bin/apply-repo-baseline.sh monte3l/NEW-REPO             # read-only comparison, exit 1 on drift, 3 if a call failed
bin/apply-repo-baseline.sh monte3l/NEW-REPO --dry-run   # also shows what --apply would run
bin/apply-repo-baseline.sh monte3l/NEW-REPO --apply     # changes the repository
```

It needs `gh` authenticated with admin rights on the repository, and `jq`.
Each item is compared with the live state first, so running `--apply` twice
changes nothing the second time. Existing labels are never rewritten. A
private repository on a free plan cannot have fork-PR approval, private
vulnerability reporting or rulesets: the script prints `SKIP` for those and
does not count them as drift.

> [!WARNING]
> The blueprint requires the `verify`, `Dependency Review`,
> `Secret scan`, `DCO sign-off` and `Commit lint` checks, `CodeQL` results
> through code-scanning merge protection, and SHA-pinned actions. `Secret scan`
> fails without `.betterleaks.toml`, and merge protection blocks every pull request while CodeQL default setup is off.
> Applying it to a repository that does not produce those checks, or that
> uses unpinned actions, blocks merges and fails workflows until that is
> fixed. Run `--check` first.

`--apply` does not write a ruleset that would block every merge. It leaves the
`main` ruleset alone and reports it as drift while a required check lacks a
`merge_group` trigger, or while CodeQL default setup is off. Turn CodeQL on,
wait until it is configured, then run `--apply` again. A private repository
whose plan has no code scanning cannot do that, so it never gets the `main`
ruleset. A failed read of the workflows stops the script with exit `3` in every
mode, and a failed read of the CodeQL state does in `--apply`, because a guess
could block the repository (tracker: M3L-443, M3L-445).

## New repository

The whole path, from the registration pull request to the local checkout, is in
[Starting a new project](new-project.md). This section covers the script.

`bin/new-repo.sh NAME` creates a repository that starts out following the
blueprint, so the first baseline check has little to report. It is the
**scaffolding phase**: it ends with a repository that follows the org baseline
and holds the owner's own documents, and it stops there. The groundwork
bootstrap is a separate phase that comes after, and nothing here runs it.

The script has three modes, and a person works between the second and the third:

| Mode | What it does | Changes |
| --- | --- | --- |
| (default) | Renders every file into a temporary directory, reads the project folder if it exists, and prints what `--apply` would do | Nothing |
| `--prepare` | Creates the project folder, `$M3L_ROOT/NAME` or next to this repository's main checkout, and renders every starter into it. No `git init`, so the folder can be edited in place | A folder on your machine, nothing remote |
| `--apply` | Checks the folder, asks once, makes the folder a repository, creates it on GitHub and applies the baseline | A repository, App installations, its settings |

The repository must be in `projects.json` already (and in the profile table),
because its description and topics come from there, and it must not
exist: the script never changes an existing repository.

What goes in is `bootstrap.json`: the starters, the workflow templates (rendered
the way the template sync renders them, so the copies classify as identical and
stay current) and the design marker. `--kind` adds the release configuration of
that kind, `--claude` the Claude Code workflow and `--private` makes the
repository private.

### The documents a person writes first

Five starters are marked `gate: true` in `bootstrap.json`: `README.md`,
`ROADMAP.md`, `SECURITY.md`, `docs/design.md` and `.claude/CLAUDE.md`. `--apply` refuses while
any of them still holds a placeholder (a `{…}` outside code, in Markdown), and
lists which. This is what makes the order work:

- The first push is the only one that skips the `main` ruleset, and from then on
  every change needs a pull request that passes `verify`.
- `verify` fails on purpose until the groundwork bootstrap replaces its
  placeholder step, so a pull request that adds the documents later cannot
  merge. They go in the first push.
- The gate reads the folder as it is, so run the script without a mode at any
  time to see what is left. `node bin/bootstrap-render.mjs NAME --scan DIR`
  prints the same as JSON.

| Starter | Why it is there |
| --- | --- |
| `docs/design.md` | The project brief: context, goals, non-goals, users, approach and open questions. The groundwork bootstrap and a new contributor read it first |
| `.claude/CLAUDE.md` | A short file for Claude Code: what the project is, `@docs/design.md`, and the conventions it cannot discover. It is under `.claude/` because a plugin repository must not have a `CLAUDE.md` at its root. Official guidance is to keep it under 200 lines and to leave out what Claude can read from the code ([Anthropic: memory](https://code.claude.com/docs/en/memory), [best practices](https://code.claude.com/docs/en/best-practices)). Which sections to add as the project grows is in the [CLAUDE.md reference](claude-md-reference.md) |
| `.claude/rules/sandbox-tests.md` | Not gated: the three rules that keep tests working under the sandbox, the same in every repository and refreshed by the template sync, see [Sandbox prerequisites](#sandbox-prerequisites) |
| `.claude/settings.json` | Wires the two org hooks (the worktree and sign-off guards) from the start, so they work from the first push and no pull request is needed to turn them on. The groundwork bootstrap adds and wires its own guards after it. Each repository then adds its own settings, so the file is never synced: the baseline item `Claude settings: starter hooks` reports a repository that stops wiring one of the two |
| `SECURITY.md` | Gated because the baseline reports its unfilled prompts as drift (`security policy: placeholders`), and on a public repository a later pull request to fix them is blocked by the red `verify`. The first real trial run showed it |
| `README.md`, `ROADMAP.md` | Filled in by the owner instead of left with placeholders ([GitHub: About READMEs](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes)) |

### Ready for the groundwork bootstrap

A scaffolded repository is not empty and has a `.git`, so
`@monte3l/groundwork` sees an existing project and runs in **adopt** mode: it
surveys the repository read-only and never overwrites a project file. Its fresh
mode refuses any folder that is not empty. The survey reads `README.md`,
`CONTRIBUTING.md`, `CLAUDE.md` and the decision records; `/customize` then
reconciles the harness (`.claude/`) file by file. Adopt mode does not write the
lock that fresh mode writes, but `--update` and `--check-update` accept an
adopted project, with more of its files marked for review.

With `--apply`, in this order:

| Step | Why this order |
| --- | --- |
| Check the folder: it exists, holds no `.git`, has every file the options render and no placeholder in a gated document | All of it is refused **before** the confirmation, because after it the repository exists and cannot be taken back |
| Ask once | Nothing has been created yet |
| `git init` in the folder, one signed-off commit, then create the repository | Nothing is pushed yet. The folder is the working tree that gets pushed, so there is no later clone. A run that stops before the repository exists removes the `.git` it made, so `--apply` can run again |
| Add the repository to the four Apps | They are installed on selected repositories, so a new one is not covered until it is added. The first real run showed gh's OAuth token is accepted; GitHub documents the call for a classic token, so another kind may be refused: that is listed for a person (organization settings, GitHub Apps, Configure, repositories), never a failure |
| Create the `release` environment and turn on immutable releases, when there is a kind | A new repository is shared no organization secret, because `orgSecrets` in `bootstrap.json` is empty: a name added there is shared in this step. The release App's two keys are not organization secrets: they are secrets of the repository's own `release` environment, limited to `main`, which the script creates and whose keys it leaves for a person (a hidden prompt on a terminal, otherwise listed with the command). The baseline reports a missing key but does not set it. This comes **before the push**, because the push starts the workflows at once, Release included, and a secret set afterwards does not rescue those first runs. These are organization or repository writes, covered by the confirmation |
| Push `main` | The ruleset does not exist yet, so this is the one direct push the repository ever gets |
| Set the topics | They come from `projects.json` |
| `apply-repo-baseline.sh --apply` | Settings, ruleset and labels. The `main` ruleset waits while CodeQL default setup is off, because it would block every pull request: the list of what is left then names the step, and `main` is not protected until it is done |
| `apply-repo-baseline.sh --check`, then the list of what is left | Placeholders in the starters, the `sync.json` entry to add, the reuse.software and bestpractices.dev registrations, and for a public repository the Scorecard alerts of its first run |

Exit `0` means done, the check is clean and nothing needs a person, `1` done but
the check reports drift or a step needs a person (a new public repository
normally ends `1`: the Scorecard alerts and the two registrations cannot be
settled on day one), `2` a refused input,
`3` a failed call. The placeholders left in the starters are always listed at
the end and never change the exit code: a person fills them in, except in the
five gated documents, which `--apply` refuses to go on without. After a failure
past the point where the repository exists, the message says how to finish by
hand, and if the push was what failed the folder keeps every file and the commit
for the retry.

It needs `gh` as an organization owner, with the `repo`, `workflow` (the push
includes workflow files) and `admin:org` scopes, which it checks before creating
anything (`--prepare` and the plan only need it to ask that the repository does not
exist). Every mode needs `gh`, `git`, `jq` and `node`.

A private repository gets neither `scorecard.yml` (it cannot check itself out) nor `dependency-review.yml` (it needs a public repository or Code Security), and the first push always shows the placeholder `verify` step failing: it fails on purpose until a person replaces it with the repository's checks.

## Design system

Every `monte3l` repository follows **m3l-design**
([monte3l/m3l-design](https://github.com/monte3l/m3l-design)). It is copied
into each project from a published release, never imported: there is no
`@monte3l/m3l-design` dependency, and a repository may diverge deliberately.
The version to record is a release tag, `vX.Y.Z`, pinned in
`design-system.json`. The script reports a repository whose `design/README.md`
is missing or names another version. It cannot fix that, because adopting the
system is a commit in the repository.

| Tier     | When                                                              | What to do                                                                                                                                                                                                                              |
| -------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Content  | Markdown only: no CSS, fonts, rendered pages or terminal colour   | Follow the markdown rules below. Add `design/README.md` with a line ``- **Version adopted:** `vX.Y.Z` ``. See this repository's own `design/README.md`.                                                                                  |
| Vendored | Any CSS, HTML or coloured terminal output                         | Add `design/README.md` with ``- **Version copied:** `vX.Y.Z` ``, then run `bin/sync-design.sh vX.Y.Z <repo>` from a `m3l-design` checkout. Keep local divergence in `design/local/`. Never hand-edit `source/`. |
| Source   | `m3l-design` itself, and only it                                  | The repository root is the release payload. `design/README.md` records ``- **Version adopted:** `vX.Y.Z` `` and ``- **Tier:** source``. |

`sync-design.sh` downloads the release, verifies its attestation and
checksums, then replaces `design/source/`, `design/tokens.css` and
`design/SHA256SUMS` and rewrites the marker. It never creates the marker and
never touches `design/local/`. Prove a copy is unedited with
`cd design && shasum -a 256 -c SHA256SUMS`.

### Re-syncing from a release

`m3l-design`'s release workflow sends `release-published` to this repository
(`notify: [".github"]`). `.github/workflows/design-resync.yml` then opens one
pull request per repository listed under `consumers` in `design-system.json`,
and one here that also moves the pin. Each runs the real `sync-design.sh` of
that tag, so the release is verified the same way as by hand, and
`bin/design-resync-pr.sh` commits the result as the release App, so GitHub
signs it and the required checks run on the pull request.

| Rule | Why |
| ---- | --- |
| The tag must be a published, stable release of `monte3l/m3l-design`, named `vX.Y.Z` | The payload only names the release. The files come from that release, never from the dispatch |
| A dispatch for a tag older than the pin does nothing | It would move every repository backwards |
| A newer release closes the open re-sync pull request of an older one, if only the release App committed to it | Two open re-syncs of the same files would conflict. A person's commits are never discarded |
| A file that is not a plain `100644` file stops the run | The API commit cannot set a file mode |
| Nothing adapts a repository to the new version | A person reads the release notes and the checks before merging |

Run it by hand for a missed tag or one repository:
`gh workflow run design-resync.yml -R monte3l/.github -f tag=v1.3.2 -f repositories="m3l-plugins"`.
A new repository that vendors `m3l-design` goes in `consumers`.

The vendored payload still includes the **docs kit**, which built the retired
docs sites. See [Retired docs sites](#retired-docs-sites).

Markdown rules, for every tier: **bold** instead of italics or underlines, a
GitHub alert matched to the severity of the point (never more than two in a
row, and `[!CAUTION]` only for data loss or anything irreversible), plain
direct sentences, and a table for tabular data.

To move to a newer version, run the script again and commit the result,
including the marker. You rarely need to: when `m3l-design` publishes a
release, `design-resync.yml` (below) does it. `m3l-groundwork/design/README.md` documents the vendored
layout in full. Its `templates/**` stay brand-neutral on purpose, so anything a
repository emits into other projects is not styled.

## Node LTS policy

Every repository pins the **Active LTS** line of Node in `.node-version` and
keeps working on each **Maintenance** line until that line reaches its end of
life. `node.json` records both: `active`, and each Maintenance line with its
end-of-life date. Move it when a new line becomes LTS, in the same pull request
that moves the pins.

| Rule | How a repository meets it |
| ---- | ------------------------- |
| Pin the Active LTS | `.node-version` holds its major (`26`). Every workflow reads it with `node-version-file: .node-version`, so there is one place to change |
| Test each Maintenance line | One separate job per line, never a matrix, each with `node-version: lts/-K` (`lts/-1` for the newest Maintenance line, `lts/-2` for the next). The `Node pin` item refuses a number after `node-version:`, and the alias keeps the lane on the line's newest patch release. Add every lane to the `needs` list of `verify` |
| Declare the real floor | A package's `engines.node` is the oldest Maintenance line it supports (`>=22.N`), not the pin. `@types/node` follows the pin |

**Why lanes, and not only `engines`:** an `engines` range claims support and
nothing proves it. The lane runs the repository's own checks on the old line, so
a Node 26 API that Node 22 lacks fails the pull request that adds it.

**Removing a lane:** the script stops asking for a line the day after its end of
life, so the lane is never drift once the date has passed. Delete the job, drop
it from `needs`, and raise `engines.node` to the next line in one pull request.
Because `lts/-K` counts from the newest LTS, a lane's number changes when
`active` moves: Node 28 (October 2027) turns `lts/-1` from 24 into 26, so list
the old Active line in `maintenance` and renumber the lanes in that same change.

## Retired docs sites

The docs sites at `<project>.monte3l.com` are retired, and a project's page is
its GitHub repository (tracker: M3L-298). Their workflow templates, starters,
Cloudflare runbook, baseline items and the `--docs` option of `bin/new-repo.sh`
are gone, so a new repository cannot start with a site nobody supports.

What is left on purpose:

| Left | Why |
| --- | --- |
| The `docs-cloudflare` environments and their two secrets, and the Cloudflare side | An owner deletes them, never a script. Until then the `docs-cloudflare:` items below hold each environment to `main` and report a workflow that names its secrets, and `bin/env-secrets.sh` still covers them |
| The docs kit in `design/source/docs-kit/` | It is part of the `m3l-design` release payload, which only a new release changes |
| `site` in `projects.json`, and the links in the profile table | They describe the sites, not the templates, and change on their own |

## Docs keep list

Internal records, such as decision records, live in a private Confluence space.
That space is on a plan with no anonymous access, so it cannot serve a page to
an outside reader, a badge or a scorer. Everything those readers need stays on
GitHub. [`docs-keep.json`](docs-keep.json) is that list, and the
`docs: keep list` item reports a Markdown file it does not name, so a new
document gets a decision instead of landing by habit.

Each Markdown file (`docs`) is checked against these sections in order, and the
first section that names it decides:

| Section | Holds | A match means |
| ------- | ----- | ------------- |
| `notDocs` | Markdown that is not documentation: `.claude/`, groundwork state, issue and pull request templates, the vendored design payload, starters, plugin content and eval fixtures | Not checked |
| `leaving` | Exact paths, per repository, of files that move to the private space | OK for now. A pattern is refused, so a new file in the same folder is still drift. The move that deletes a file also removes its line |
| `keep` | Patterns with a `reason` and a `why` | OK |

A pattern without `repos` applies to every repository. `*` stays inside one
folder and `**` crosses folders. The reasons:

| Reason | The file stays because |
| ------ | ---------------------- |
| Required | A badge, Scorecard or the GitHub community profile reads it in the repository |
| Conditional | A Best Practices or Baseline answer, or an outside reader, needs a public URL |
| Agent | It is agent instructions, or state a skill diffs |
| Agent-read | A skill, rule, hook or `CLAUDE.md` links it, and a local Claude Code session has no Confluence connector |
| Parity | A doc-parity module reads it |
| Packaged | It ships in a package and the registry page shows it |
| Functional | A script, the audit or GitHub reads it |
| Generated | A tool writes it |

To keep a new document, add its path to the `keep` entry with the right reason,
or a new entry with a `why`. To move one, copy it to the private space and
delete it in the same pull request that removes any line naming it. A file is
judged by its path, not its text, so renaming a kept file needs a new entry.

New repositories start without `docs/decisions/` or a `knowledge/` skeleton, and
the baseline no longer asks for decision records in the repository.

### Confluence freshness

A page in the private space has no commit to date it by, so
`.github/workflows/confluence-freshness.yml` covers it: every Monday it reads each current page below
"Projects" in the "Monte3L Docs" space through the Confluence REST API
(`bin/confluence-freshness.mjs`, rules in `bin/lib/confluence-freshness.mjs`)
and keeps one issue, **Confluence pages need review** (tracker: M3L-292).

| Question | Answer |
| --- | --- |
| When a page needs review | Neither its last edit nor its review date is within 180 days. A review date that cannot be read, or lies in the future, is a finding too |
| Where the review date comes from | A content property `reviewed` whose value is a `YYYY-MM-DD` string, else a **Reviewed** row in the page's Page Properties macro, which is how a person sets one in the editor |
| What the issue shows | Counts, and a link to each page by its ID. Never a title: this repository is public and the pages are not. A link opens only for someone signed in |
| What it needs | The `confluence-read` environment, created by an owner: the secrets `CONFLUENCE_EMAIL` and `CONFLUENCE_TOKEN` (a read-only API token with the scopes `read:space:confluence`, `read:page:confluence` and `read:hierarchical-content:confluence`), and the variable `CONFLUENCE_API` (`https://api.atlassian.com/ex/confluence/CLOUD-ID` for a token with scopes) |
| How to prove it | Run it by hand with `max_age` set to 1: every page is reported and the issue opens. The next run without it closes the issue |

A failed call fails the run and leaves the issue as it was, so a broken check
never reads as a clean one. So does a run that finds no page below "Projects",
which is what a token that cannot see them would report. Atlassian API tokens expire, a year at most, so a
run that starts failing with 401 is the first thing to check. Never set a review
date only to clear the issue.

## Descriptions

What monte3l says about each repository is one set of words in three lengths,
all kept in `projects.json`, so the GitHub page, the manifest, the org profile
and the social card never drift apart.

| Text | Where it lives | Rule |
| --- | --- | --- |
| **Card line** | `projects.json` `card` only. `m3l-design`'s `bin/build-brand.mjs --social` prints it on the repository's social card | Up to 120 characters, so it fits two card lines without an ellipsis |
| **Description** | `projects.json` `description`, the GitHub About text, and the manifest's `description` (`package.json` or `plugin.json`) | Up to 200 characters. The card line, expanded. The script reports a GitHub description that differs, and a plugin's `check-plugin-metadata.mjs` a manifest that does |
| **Profile row** | `profile/README.md`'s table: the description, a full stop, then the link to the docs site when `projects.json` gives a `site` | Written from the description, never edited on its own |
| **Topics** | `projects.json` `topics`, set on GitHub | One to eight, lowercase words joined by hyphens. `claude-code` for a Claude Code project, plus what it is |

**Wording**, for the card line and the description alike:

- Open with a noun phrase for what it is: "A CLI that…", "A Claude Code plugin that…", "The design system…".
- Plain words, addressed to the reader where it fits: "the prompts you type", "where your output tokens go".
- One clause. No colon or semicolon list.
- No final dot and no ellipsis. A card or an About line just stops.
- UK spelling in the Oxford style: `-ize` as in organization and standardize, but colour, behaviour, catalogue and licence. Names such as `color-*` tokens, `/customize` and `LICENSE` are identifiers, so they are never respelled. "Claude Code" is always capitalized.
- Name monte3l only where it is the point: the marketplace, the design system and this repository. Elsewhere the card and the page already say it.

**Organization details** (`org.json`): the display name is `monte3l`, as in prose; only the logo is set in capitals. The description is the profile's tagline without its full stop. An Owner sets these in the organization settings, or with
`gh api -X PATCH orgs/monte3l -f name=... -f description=... -f blog=...`.

`bin/doc-parity.mjs` fails on a card line or description that breaks these rules, a profile row that does not carry its description, and a profile tagline that is not `org.json`'s description. To change a text, edit `projects.json`, rewrite the profile row, change the manifest in the repository and run `gh repo edit` (the script prints the command). Then render the social card again with `node bin/build-brand.mjs --social <dir>` in `m3l-design` and upload it in the repository's settings.

## Org audit

`.github/workflows/org-audit.yml` runs `bin/apply-repo-baseline.sh` in its
default, read-only mode against every repository every Monday, through
`bin/org-audit.sh --public`. It keeps one issue in this repository, **Org
baseline drift**, labelled `area:ci` and `freshness`: opened or rewritten when the counts
change, closed when the organization is clean. It is the scheduled form of the
`/org-drift` skill.

> [!IMPORTANT]
> This repository is public, so the issue, the job summary, the logs and any
> artifact are readable by anyone. The scheduled run therefore publishes
> **counts only**: how many repositories differ and how many items. Which
> repository differs, and in which setting, would tell an outsider where to
> aim, so it never leaves your machine. Read the detail with `bin/org-audit.sh`
> (or `/org-drift` in Claude Code) and an admin token. Do not add per-repository
> output to the workflow, to a summary or to an artifact.

| Exit code | Meaning | What the audit does |
| --- | --- | --- |
| 0 | No drift | Closes the issue |
| 1 | Drift | Rewrites the issue with the new counts. The run stays green, because the issue is the report |
| 2 | Usage or a missing tool | Fails the run |
| 3 | A call failed, so a repository could not be checked | Counts it in the issue where it can, and fails the run, so a broken audit is never read as a clean one |

The workflow has no inputs. A dispatch input is shown on the public run page,
and a step's `env:` value in the public log, so naming a repository there would
publish it. To audit one repository, run `bin/org-audit.sh --repos NAME` locally.

### One-time setup (an Owner)

| Step | Where | Value |
| --- | --- | --- |
| Create the App | Organization settings, GitHub Apps | `monte3l-audit`, no webhook, no user authorization. **Read-only** repository permissions: Actions, Administration, Contents, Environments, Issues, Metadata, Code scanning alerts. **Read-only** organization permissions: Administration, Secrets. A later change to the permissions stays pending until an Owner accepts it on the installation, and the workflow's `permission-*` inputs must not ask for more than the installation holds |
| Install it | The App's page | **Selected repositories**: every repository today. A new repository is **not** covered until it is added here, so the audit does not read it |
| Create the environment | `monte3l/.github`, Settings, Environments | `org-audit`, deployment branches limited to `main`, no reviewers needed |
| Add two environment secrets | Same environment | `AUDIT_APP_CLIENT_ID` and `AUDIT_APP_PRIVATE_KEY` |

> [!WARNING]
> The App's private key can read every repository's settings and the names of
> the organization's secrets. It belongs only in the `org-audit` environment.
> The workflow mints the token in one step and passes it to no other, and
> `.github/environments.json` lists the environment so the weekly cleanup does
> not remove it.

The App has no write permission. The issue is written with the workflow's own
`GITHUB_TOKEN`. **Issues** read lets it list labels on a private repository and
**Environments** read lets it read environment secrets. A token without them
prints `SKIP` for those two items, never a false `OK`. The token covers every repository the App is installed on,
which `zizmor` flags (`github-app`); the workflow ignores that one finding on
that one line, with the reason beside it.

### What "no drift" covers

**No drift** means none in the items that ran. Under the App token the baseline
prints `SKIP`, which is not drift, for what it cannot read, and the issue shows
counts only, so a closed issue is not proof that everything was verified. The
job summary says how many items were skipped. Run `bin/org-audit.sh` with your
own admin token now and then: its report has a SKIP column per repository.

> [!IMPORTANT]
> The scheduled run cannot see the merge settings or **who may bypass the
> rulesets**. A change to either shows up only in a local admin run, so run one
> after anything that touches rulesets or repository settings.

| Item | Skipped under the App token | Until |
| --- | --- | --- |
| `release: app installation` | Always. GitHub's `GET /user/installations/{id}/repositories` accepts a user access token only | Never: only an admin token can run it |
| `labels` | Only if the token lacks **Issues** read (the App has it) | The token has it |
| `env-janitor: environment secrets`, `docs-cloudflare: environment secrets` | Only if the token lacks **Environments** read (the App has it) | The token has it |
| `env-janitor: org secrets`, `docs-cloudflare: org secrets` | Only if the token cannot read the organization's secrets (**Secrets** read at the organization) | The token has it |
| `security: Dependabot alerts`, `security: Dependabot security updates` | Only if GitHub answers the token with a 403. A 404 is read as off, so a token that GitHub answers with 404 still shows drift | The token can read those settings |
| `repository settings` (the merge settings) | When GitHub does not return them to the token, so every key reads as absent. It does not, with no token at all | Never for the read-only App, as far as I know. Only a local admin run checks them |
| `ruleset: NAME: bypass actors` | When GitHub does not show who may bypass the ruleset to the token. The rest of the ruleset (rules, conditions, enforcement) is still compared | Never for the read-only App, as far as I know. Only a local admin run checks who may bypass the rulesets |
| Items a plan cannot have (rulesets and fork-PR approval on a private free-plan repository, OpenSSF for `.github`) | On any token | The plan changes |

## Keeping the standard current

The standard follows policies that other people change: which checks OpenSSF
Scorecard runs, what the OpenSSF Baseline and the Best Practices criteria
require, and what the REUSE specification says. The organization's Claude Code
guidance and work can also build on the recipes Anthropic publishes, which are
not a policy but age the same way. Nothing told us when one moved.
`.github/workflows/freshness.yml` now compares each with the value a person last
reviewed, every Monday, and keeps one issue, **Upstream policy changed**, up to
date. It closes the issue when nothing differs.

| Source | What counts as a change | Why that signal |
| --- | --- | --- |
| OpenSSF Scorecard checks | A check added, removed or re-rated (name and risk level) | The file also changes for doc-link fixes, so the last commit would fire most weeks |
| OpenSSF Scorecard releases | A new release of `ossf/scorecard` | A check can score differently under the same name and risk level. The release notes can list these, as `v5.7.0` did under "Score changes", and the link opens them. A Baseline change links to its release page the same way |
| OpenSSF Baseline | A new release of `ossf/security-baseline` | It publishes tagged releases |
| OpenSSF Best Practices criteria | A new commit under `criteria/` in `ossf/best-practices-badge` | It has no releases, and the commits there change the criteria |
| REUSE specification | A new released heading in `fsfe/reuse-website`'s `CHANGELOG.md` | The site has no releases or tags |
| Anthropic Claude cookbooks | A new commit that touches `registry.yaml` in `anthropics/claude-cookbooks` | It has no releases, and a commit that only changes dependencies or CI leaves the registry alone. So does an edit to a recipe whose entry stays the same, which is therefore not reported |

The workflow only reports, and it never accepts a change. To review one:

1. Read the linked change.
2. If something here should follow, update what `affects` in
   `blueprint/upstream.json` names. A re-rated Scorecard check can change which
   findings to fix or dismiss, and a new Baseline release can raise the level in
   `openssf.json`.
3. Run `bin/upstream-watch.sh --accept NAME` and commit `blueprint/upstream.json`
   in the same pull request.

> [!NOTE]
> `--accept` states that you have looked. Do not run it to silence the issue.
> The first values in `upstream.json` record what each source said on the day the
> watcher was added. They are a starting point, not proof that the standard was
> checked against them.

## Workflow template sync

A workflow copied from `workflow-templates/` is never updated by GitHub, so a
change to a template used to reach no repository. `bin/template-sync.mjs`
compares each consumer's copy with the template, read-only, and
`freshness.yml` reports the result every Monday in one issue, **Workflow copies
are behind their templates**. The issue and the job summary hold **counts only**
(`--public`): how many copies are behind and in how many repositories, never which
one. The repository is public and a name would tell an outsider where to aim. Run
`node bin/template-sync.mjs` with `gh` access for the full comparison. Eleven
verbatim starters are compared the same way, see [Starters](#starters).

The log of `template-sync.yml` follows the same rule, and a test drives both scripts
through every path it can reach to hold it (`tests/sync-log-public.test.mjs`). In a
workflow run (`GITHUB_ACTIONS=true`):

- `template-sync.mjs --write` prints only `refreshed N copies`. Its error messages, in
  the plan job too, name no repository, file, template or `gh` text.
- A copy held back because its refresh would rename a job is not mentioned in the log.
- `template-sync-pr.sh` prints how many files and bytes, never which files, versions,
  branch, title or commit author. A refusal says how many changes it refused, and a
  failed `gh` call says only that it failed, with its own message dropped.

Run by hand, both print the full detail and the full messages: that is the audit view.
What a public log still shows:

| What | Why |
| --- | --- |
| The repository being refreshed | The step environment, the token action's inputs and `actions/checkout` print it, not these scripts. The names are already public in `sync.json`. |
| That a leg ran for it | A leg exists only for a repository with a stale copy, so its existence says that one is behind. Not which file, how far, or why. |
| The URL of the pull request it opened | The script prints it, and it holds the repository name. The pull request is public in the other repository. |

A failure that is not one of those cases, such as an uncaught error from `jq`, can still
print what the tool prints. The script does not trap every exit.

The template is first **rendered** for the repository: `https://PROJECT.monte3l.com`
becomes its site, and a block between `# sync:if FLAG` and `# sync:end` stays
only in a repository that has that flag in `sync.json`. Then the two are
compared in two ways, on purpose not equally forgiving. A **lenient** comparison
ignores comments, blank lines, the SPDX header and action pins, and can only
decide that nothing needs doing. A **strict** comparison ignores everything
except the SPDX header, blank lines and pins, and decides that a copy is stale.
A line that starts with `#` is not always a comment: inside a script it can be a
heredoc heading, and a person who commented a step out leaves one behind.
Dependabot owns the pins in each repository.

| State | Meaning | What happens |
| --- | --- | --- |
| Identical | The copy is the rendered template | Nothing |
| Equivalent | Same text once comments, blank lines and pins are ignored | Nothing |
| **Stale** | Strictly equal to an **older** version of the template | Reported |
| Custom | Anything else: a person's change | Never a finding, never overwritten |
| Custom, lagging | Custom, made from an older version, and missing a change the template made since | Counted in the weekly job summary, never a finding, never overwritten (tracker: M3L-123) |

A custom copy's **base** is the template version it shares the most behaviour
lines with, the newest on a tie. It lags when that base is an older version and
the copy still lacks a line the template gained since, or still has one the
template dropped. The base is a guess, and a person may keep an old line on
purpose, so a lagging copy is a count for a person to look at, never a reason to
refresh. `node bin/template-sync.mjs` by hand marks it `C<` and names it.

The error to avoid is calling a custom copy stale, because a refresh would
overwrite someone's work. So a copy is stale only if it strictly matches a
version the template really had, and nothing looser. The tool also stops with an
error, and never reports "nothing", when it cannot read a repository in full or
the template history is missing, because the weekly job closes its issue on a
clean result.

Keep per-repository data out of a template. A package allow-list or a URL in the
file turns every copy custom. A URL is a parameter (`PROJECT`), an optional step
is a `sync:if` block, and data belongs in a config file the workflow reads.
`workflow-templates/release.yml` has the one block today (`assets`, the tarball job), but it
is `unmanaged`, so nothing renders it per repository: it reaches a repository only
when a person copies the file and removes the markers. A copy made through
Actions, New workflow keeps the markers as comments, which is why that job also
tests a repository variable at run time (see [Releases](#releases)).

`verify.yml` and `release.yml` are `unmanaged`: their lanes and inputs belong to
each repository, and no `sync:if` flag can say which lanes a repository has.
`claude.yml` is `managed`: its options (authentication, `--allowedTools`) are
comments to uncomment, so a copy that someone changed reads as custom and is never
touched, and one that is only an older version gets the current gate on who may
trigger it.

### Starters

Eleven verbatim files from `files/` are compared the same way: `CODEOWNERS`,
`editorconfig`, `gitattributes`, `betterleaks.toml`, `policies.yml` and
`scancode-config.yml` (the ScanCode license policy and ignored paths; a copy
that lists its own ignored paths is custom and stays as it is),
`sandbox-tests.md` (the test rules, written to `.claude/rules/sandbox-tests.md`,
see [Sandbox prerequisites](#sandbox-prerequisites)), `guard-shared-checkout.mjs`
(the worktree guard), `require-signoff.sh` (the sign-off guard),
`check-plugin-metadata.mjs` (a plugin's manifest parity check, at `tools/ci/`)
and `working-tracker-items.md` (the Claude Code skill that takes a tracker item
from reading to close-out, written to
`.claude/skills/working-tracker-items/SKILL.md`), see
[Claude Code guards](#claude-code-guards).

`m3l-groundwork` owns the other guards (`guard-secret-writes.mjs`,
`guard-double-background.mjs`, `guard-shell-portability.mjs`,
`guard-git-push-signed.mjs`), the push guard's helper `signed-range.mjs` and the
Vitest reporter `vitest-summary.mjs`. A repository gets and updates them through
the groundwork bootstrap and `--update`, never through this sync, so two sources
cannot hand out two versions of one file (tracker: M3L-315).

A repository may keep a starter at a few paths (`CODEOWNERS` at `.github/`, the root or `docs/`). They are listed
under `starters` in `sync.json`, and the first path is where a new repository
gets the file, which `bin/sync-parity.mjs` checks against `bootstrap.json`.
`check-plugin-metadata.mjs` is the exception: `bootstrap.json` excludes it with a
reason, because only a plugin copies it, so it has no bootstrap path to match. The
sync refreshes a plugin's stale copy and never adds one to another repository. A
repository that keeps a file elsewhere says so under `repos.<name>.paths`, which
is also how `m3l-mentor` and `m3l-groundwork` show their `ci.yml` as the
`verify` copy.

Two optional keys keep a refresh from doing harm. A starter may list `requires`
(the starters it imports or cannot work without; none does today, since the push
guard and its helper moved to `m3l-groundwork`): it is refreshed
only when every starter it needs, in the same repository, is current or is
refreshed in the same run. Beside a needed starter that is custom, missing or skipped it
is held back (`H4` in the table, `HELD` in the data), nothing is written for it,
and the findings (the local run, never the public issue) say so: `m3l-x: GUARD is 4
versions behind its starter, but is not refreshed: HELPER is
custom. Refresh the pair together by hand`. A repository may also leave a
template or starter out for good with `repos.<name>.skip` (a list of names): it
is not read, written or reported (`skip` in the table), which is how a repository
that keeps its own version on purpose says so. `bin/sync-parity.mjs` fails on a
`requires` that names no starter, and on a `skip` that names neither a template
nor a starter.

A repository may also keep extra verbatim copies of a starter, its twins, such as a
template folder it emits projects from. No repository lists any today:
`m3l-groundwork` kept its guard twins under `templates/core` until it took the
guards over (tracker: M3L-315). `repos.<name>.twins` maps a starter to a
list of paths (`"STARTER": ["templates/core/PATH"]`).
Each twin is a unit of its own, shown as `STARTER+1`, `STARTER+2` in the table, and
refreshed exactly like the starter's main copy: the same history decides whether
it is stale (only an older version is, so a twin that someone edited stays
custom), it keeps the header it has or none, and `bin/template-sync-pr.sh` sends
its path because `sync.json` names it.

A twin is refreshed on its own, even when the main copy of the same starter in that
repository is custom. A repository that pins the two to match then sees its CI fail on the sync pull request, which is
visible and is the point: someone brings the other copy up to date. A twin of a
starter that `requires` another waits for the twin of that one, and the two are paired
by position in their lists, so list a guard's twin and its helper's twin at the same
place; with no twin at that position the main copy is the one it waits for. Skipping a
starter skips its twins. `bin/sync-parity.mjs` fails on twins of something that is not
a starter, on a value that is not a non-empty list of paths, and on a path that leaves
the repository, is already the path of a starter or of another twin, or equals a
repository `paths` value. `bin/template-sync.mjs` stops with exit 2 on the same
malformed values.

Most copies are custom on purpose. `m3l-design`'s `.gitattributes` keeps bytes
exact for its checksums, and `m3l-prompt-optimizer`'s `.betterleaks.toml` allows
one known false alarm. A custom copy is never a finding and never overwritten (a
lagging one is only counted). Only a copy that strictly equals an older
version of the starter is refreshed, and only at a path `sync.json` lists,
under `starters` or in the repository's own
`paths`: `bin/template-sync-pr.sh` reads that list and refuses any other file. A
refresh keeps the SPDX header the copy has, in the `#` or the `//` form, at the
top of the file or after a shebang, and a copy with none gets none. A line that
says SPDX anywhere else is the file's own text, so such a copy is custom and
never overwritten. A repository decides
what header its files carry (REUSE, or an inline check such as
`m3l-groundwork`'s `check-license-headers`), and a workflow that lost its header
fails that check. The comparison ignores the header, so the refreshed file reads
as equivalent on the next run. A file that holds per-repository content (`SECURITY.md`,
`REUSE.toml`, `dependency-review-config.yml`) is not a starter here. The
baseline's placeholder items check the first two for a starter that was never
filled in.

### Refreshing stale copies

`.github/workflows/template-sync.yml` opens one pull request per repository that
has a stale managed copy. It is started by hand (`gh workflow run
template-sync.yml -f dry_run=false -f repositories="m3l-plugins"`) and, with
`dry_run` on (the default), only lists what would change.

| Rule | Why |
| --- | --- |
| Only a **stale** managed copy is written, with the current template rendered for that repository | A custom copy is someone's work |
| A copy whose refresh would change the set of job names is left out, and said so in the log | A required check is a job name: renaming one stops merges |
| Only existing files are sent, and only a workflow under `.github/workflows/` or a file at a path listed in `sync.json` (a starter's paths, or the repository's own `paths`). The script refuses anything else | A sync refreshes, it never adds or removes, and the App cannot be made to write elsewhere |
| The file is the template with the **template's pins** | A pin can be tied to an input in the same file: an older `zizmor-action` cannot install a newer zizmor `version`. Dependabot in the repository moves the pins on afterwards |
| One branch per set of files (`chore/template-sync-<hash>`): a repeated run finds its own pull request, and one a person closed is not opened again | Closing it was an answer |
| A newer pull request closes an older one of the bot, if only the bot committed to it | A person's commits are never discarded |
| The commit goes through the API as the App | GitHub signs it, and the required checks run on the pull request |

It uses its own App, **`monte3l-sync`**: repository permissions `contents`,
`pull requests` and `workflows` write and `metadata` read, no webhook, installed
only on the consumers listed in `sync.json` and on the projects registered at
bestpractices.dev (see [OpenSSF Best Practices sync](#openssf-best-practices-sync),
which also needs `issues` write), never on `.github`. The key is in
the `template-sync` environment of `monte3l/.github` (`SYNC_APP_CLIENT_ID`,
`SYNC_APP_PRIVATE_KEY`), limited to `main` and listed in
`.github/environments.json`. It stays apart from the release App, which holds
`workflows` only to create and publish a release (see
[Which commit is released](#which-commit-is-released)). Each leg mints a token for the one repository it changes.

The workflow runs every Monday at 06:15 UTC, an hour after the weekly
`freshness.yml` issue reports what is stale, and a scheduled run is a real one:
it opens the pull requests. A run that finds nothing stale opens nothing, and a
person still reviews and merges each pull request. Started by hand it only
reports, unless `dry_run` is turned off.

## OpenSSF Best Practices sync

A project's answers live twice: in `.bestpractices.json` and on
bestpractices.dev. Without a job, every change, however small, is typed into
the other one by hand. `bestpractices-sync.yml` compares the two for every
registered project, criterion by criterion, and closes the gap. It finds a
project by its repository URL, and trusts it only when the repository's own
README badge names it: anyone can claim a URL on the site, but only someone who
can commit to the repository can add the badge. A project with no badge, or a
badge for another id, is reported as unchecked and nothing is written for it.
Registering on bestpractices.dev and adding the badge is all it takes to be
included. A repository in `openssf.json`'s `exempt`, a private one, an archived
one and a fork are skipped.

Which side is ahead is decided against the last answer both sides held, not
against a timestamp: the site keeps none per criterion.

| File vs last agreed | Site vs last agreed | What happens |
| --- | --- | --- |
| Same as the site | Any | Nothing: recorded as agreed |
| Unchanged | Changed | **Site ahead.** A pull request from `monte3l-sync` puts the site's answer in the file |
| Changed | Unchanged | **Repo ahead.** The project's tracking issue gets a link that opens the site's form with the file's answers filled in |
| Changed | Changed, and different | **Conflict.** The issue lists both answers. Nothing is changed |

The last agreed answers are a hidden `bp-agreed` line in the tracking issue
(`OpenSSF Best Practices sync`, labels `bestpractices-sync` and `freshness`), one
short hash per criterion. Every checked project has one: it is open while a
person has something to do, and closed otherwise, so it only holds the line.
The `bestpractices-sync` label is created by the job, not by the baseline, which
would otherwise report it missing in every repository.

A project with no such line yet gets **no guess**: the last agreed answer is
"unset" for every criterion. An answer on one side only goes to the other (a
file answer the site lacks becomes a link to save, and a site answer the file
lacks goes into a pull request), and an answer on both sides that differs is a
conflict, listed once with both texts for a person to settle. Deciding which
side is newer from the site's last edit overwrote better wording in the file and
pruned answers the site never had, so the job does not do it. The line only
records answers both sides were seen to share. A line from version 1, written by
the first runs, is ignored for the same reason.

> [!IMPORTANT]
> One step stays with a person: the **Save** click for a change made in the
> file. bestpractices.dev only saves an answer when a logged-in person submits
> the form, and offers a job no token to do it. The proposal link fills the form
> in and forces exactly the changed answers, so the click is all that is left.
> The other way to write, a copied session cookie, expires after 48 hours and is
> not what the site recommends, so this job does not use it.

What counts as a difference is strict on purpose:

| Rule | Why |
| --- | --- |
| A justification differing by one character is a difference | The point is that a small change needs no manual edit |
| Line endings and trailing whitespace do not count | Editors and the site's form add them |
| `?`, `unknown` and a missing key are the same answer | The site ignores `?` in the file |
| A criterion is synced only if it is in the upstream `criteria.yml` or `baseline_criteria.yml` at the commit `upstream.json` records as reviewed | A file's other keys (`name`, `description`) are never touched |
| `achieve_passing` and `achieve_silver` are not synced | BadgeApp sets them from the level below |
| A status the site would reject (an unknown word, `N/A` where it is not allowed) is reported, and the file is not rewritten while one remains | Rewriting would silently drop it |

The workflow runs every day at 05:30 UTC, and a scheduled run is a real one.
Started by hand it only reports, unless `dry_run` is turned off. A bestpractices.dev
outage makes that project unchecked, never a pull request, and the run fails
after the others were handled.

| Rule | Why |
| --- | --- |
| The pull request branch is `chore/bestpractices-sync-<hash>` and the commit goes through the API as the App | A rerun finds its own pull request, a closed one is not opened again, and GitHub signs the commit |
| Only one file is sent: `.bestpractices.json` or `.project.d/bestpractices.json` | A checkout holding anything else is not what the workflow made |
| The file keeps its own key order and spelling, and an unchanged value is left as written | A pull request shows the answers that moved, not a reordered file. A new answer goes after the last key, or right after its status key for a justification, and a file that does not exist yet is written in criteria order |
| A symbolic link anywhere on the answer file's path stops the write | The checkout comes from the project, and the tools are checked out next to it |
| A pull request does not overwrite a criterion changed in the file | That one goes to the issue as a link |
| Requests to bestpractices.dev go at one a second | The pace the site asks for |
| A run page and a log hold counts only | This repository is public |

It uses the same App as [Workflow template sync](#workflow-template-sync),
`monte3l-sync`, with one more repository permission, **issues write**: the
tracking issue lives in the project's own repository. The issue step gets its
own token with that permission alone, and the pull request step a token without
it. One leg runs at a time, because the pace to bestpractices.dev holds inside a
process, not across jobs. The key is in the
`bestpractices-sync` environment of `monte3l/.github` (`SYNC_APP_CLIENT_ID`,
`SYNC_APP_PRIVATE_KEY`), limited to `main` and listed in
`.github/environments.json`. Raising the App's permissions asks each installation
to accept them, and the App must be installed on every project it syncs.

### Settling conflicts

The job never settles a conflict: both sides moved and differ, so which wording
is right is a person's call. `bin/bestpractices-settle.mjs` carries that call
out. It reads a decisions file, JSON of `repository`, `criterion`, then `"file"`,
`"site"` or custom wording, and **keep it outside every repository**: it names which projects
differ on which criteria, and this repository is public. The tool is a local
one and refuses to run in a workflow for the same reason.

| Decision | What the tool does | Who finishes it |
| --- | --- | --- |
| `file`: keep the file's wording | Prints a link per section that opens the site's form with exactly those answers filled in | A person opens it and clicks **Save** |
| `site`: keep the site's wording | With `--write DIR`, writes the site's answers into the file in the checkout at DIR, changing only those criteria | A person reviews the diff, commits with `git commit -s` and opens the pull request |
| `{ "status": "Met", "justification": "..." }`: custom wording, when neither side's text is right | Does both: a Save link carrying that text, and with `--write DIR` the same text written into the file. The status must be Met, Unmet or N/A, and N/A only where the criterion allows it | A person clicks **Save** and opens the pull request, then the two sides match |

**Agreement does not prove an answer is true.** The sync compares the two sides
and questions a criterion only when they differ, so an answer both state wrongly
passes unnoticed. In `m3l-design`, "released assets carry the same MIT license"
was caught only because it happened to be a conflict: the release also ships the
brand files, which carry their own notice and are not under the MIT terms. Custom wording
may therefore amend a criterion where file and site agree, and only custom
wording: `file` and `site` mean nothing where there is no other side. A
criterion with a change waiting on one side, or one that already has the answer
on both, is skipped and reported. Reading the answers for what the release
really contains is a person's check, not the job's.

Each decision is checked against the state found now. A criterion that is no
longer a conflict, because a side moved since the choice was made, is skipped
and reported, never applied, so a stale choice cannot overwrite a newer answer.
A conflict with no decision stays one. A file that holds an answer the site would
reject is not rewritten. Once the two sides match, the next run of
`bestpractices-sync.yml` records the agreement and closes the conflict.

## Environment cleanup

GitHub creates an environment the first time a job references it and never
removes it. A repository with at least one deployment environment (such as an
`npm-publish` release gate) therefore also
carries the `env-janitor` environment and the weekly cleanup workflow.
`m3l-groundwork` is the reference implementation, and its
`docs/environment-janitor.md` explains the App permissions and the policy
format.

| Piece | Where |
| --- | --- |
| Workflow | Copy `workflow-templates/environments.yml` to `.github/workflows/environments.yml`. It checks out `m3l-groundwork`'s `bin/` at a pinned commit and runs the cleanup script, so there is one copy of the code |
| Policy | `.github/environments.json`, started from `files/environments.json`, lists every environment the repository's workflows reference, each with a `retain` window and the settings to check for drift. Keep `env-janitor` in it with `retain: 0`. An environment not listed is deleted, unless it has required reviewers or secrets, in which case it is reported and left alone |
| App | Install `monte3l-env-janitor` on the repository (organization settings, GitHub Apps, selected repositories). Never organization-wide |
| Environment | `env-janitor`, restricted to `main`. It scopes the job to `main` and holds its two secrets |
| Secrets | `JANITOR_APP_CLIENT_ID` and `JANITOR_APP_PRIVATE_KEY` are **secrets of the `env-janitor` environment** of each repository that runs the cleanup, set with `bin/env-secrets.sh set NAME`. They are not organization secrets |

The script creates the environment and adds the `main` branch policy. It also
removes the repository from an organization secret of the same name, but only
once the environment holds the secrets:

```sh
bin/apply-repo-baseline.sh monte3l/<repo> --dry-run   # read what it would do
bin/apply-repo-baseline.sh monte3l/<repo> --apply
```

It never creates or deletes a secret, or installs the App: those need the key
material or an org setting. `env-secrets.sh` writes the values. It also reports the pinned planner commit and
whether the last run succeeded, as the `env-janitor:` items in
[Repository standard](#repository-standard).

> [!WARNING]
> An org secret reaches every workflow in each repository it is shared with,
> on any branch a collaborator pushes, where an environment secret reaches
> only the job running on `main` in that environment. The key can mint an
> `administration: write` token for every repository the App is installed on,
> so it is kept out of the organization's secrets. Only `environments.yml` may
> reference the two secrets, and the script reports any other workflow that
> does, and any organization secret of the same name still shared with the
> repository.
> The organization secrets that remain, which only a Dependabot run can read,
> are recorded in this repository's `SECURITY.md` under
> "Accepted: organization secrets".

To rotate the App's key, generate a new one in the App's settings, then run
`bin/env-secrets.sh set JANITOR_APP_PRIVATE_KEY` (the value is read from a hidden
prompt and written to every repository's `env-janitor` environment), run
`bin/env-secrets.sh check` to confirm no copy is stale, dispatch one
repository's workflow with `dry_run` on, and delete the old key. Rotate on any exposure, on a change of maintainer, and yearly, since
the key does not expire.

Run the workflow once with `dry_run` left on and read the job summary before
the first scheduled run applies anything. Add every new `environment:` name to
`.github/environments.json` in the same change that introduces it, and list
the two secrets in the repository's `SECURITY.md` as secrets of the `env-janitor` environment.

## Releases

Every repository releases the same way: Conventional Commits in, one release
pull request, a draft release, an attested and published release. The
shared part lives here, and a repository adds only what is its own (an npm
publish, a tarball).

```text
repo release.yml
  prepare   calls release-prepare.yml   release PR, or on merge: tag + DRAFT release
  <own job> runs only if a release was created; attaches assets to the draft
  finalize  calls release-finalize.yml  attest assets, publish, dispatch to consumers
            (or release-publish.yml: publish and dispatch only, for a repository that attests itself)
```

| Step | Who | What |
| ---- | --- | ---- |
| Commit | A person | A Conventional Commit. `commit lint` fails a pull request whose title or commits are not |
| Release PR | `release-prepare.yml` | release-please opens or updates one pull request with the version bump and changelog. Review and merge it like any other |
| Draft | `release-prepare.yml` | On merge it tags the commit and creates a **draft** release |
| Assets | The repository's own job | Attaches its files to the draft. A repository with no assets has no such job |
| Publish | `release-finalize.yml` | Attests the assets, if there are any, and attaches the attestation's bundle to the draft as `<tag>.sigstore.json`, then publishes. The bundle shows which workflow built the files, which GitHub's own attestation of an immutable release does not. A repository whose own job already attested the assets and attached its own bundle calls `release-publish.yml` instead, which only publishes (see below). Publishing is last because an immutable release locks its tag and assets. GitHub attests an immutable release itself, so a release with no assets has an attestation only when immutable releases are on for the repository |
| Notify | `release-finalize.yml` or `release-publish.yml` | Sends `release-published` to each repository in `notify`, so a consumer such as `m3l-plugins` can open its pin pull request |

### Which finalize file to call

A called job's permissions are fixed in the called file, and a caller job must
grant at least what they ask for. So the choice is made by the file, not by an
input:

| File | Use it when | The caller job grants |
| ---- | ----------- | --------------------- |
| `release-finalize.yml` | The shared workflow attests the assets. The default, and what `workflow-templates/release.yml` uses | `contents: write`, `id-token: write` and `attestations: write` |
| `release-publish.yml` | The repository's own job already attested the assets and attached its own bundle, so only the publish is left | `contents: write` |

`release-finalize.yml` still has `attest: false`, but it cannot lower what the
file asks for, so a caller that uses it must grant all three permissions
anyway. Both files share one concurrency group, so they cannot race.

> [!WARNING]
> A caller job that grants less than the called file asks for does not fail one
> job: GitHub refuses the whole run before any job starts (a `startup_failure`
> with no jobs). The message is on the run page:
> `The nested job 'publish' is requesting 'attestations: write, id-token: write',
> but is only allowed 'attestations: none, id-token: none'.` Seen by calling
> `release-finalize.yml` from a job that granted `contents: write` only.

The pull request and its commits are made as the **release App**, not
`GITHUB_TOKEN`. A `GITHUB_TOKEN` pull request triggers no required checks, and
GitHub signs a commit the App makes through the API, so the `main` ruleset's
signed-commits rule holds with no bypass actor.

### Which commit is released

The released commit is the one the release pull request merged as. It is not
always the run's own commit (`github.sha`): a run can wait for an approval while
`main` moves on, and a later run picks up a release that failed. From commit
`07b3dcd` of the shared workflows, the first that
`workflow-templates/release.yml` pins with these rules:

| Rule | Why |
| ---- | --- |
| The App token that creates the release and the one that publishes it have `workflows: write` | If a file under `.github/workflows/` changed on `main` after the released commit, GitHub refuses [to create](https://docs.github.com/en/rest/releases/releases#create-a-release) and [to update](https://docs.github.com/en/rest/releases/releases#update-a-release) the release without it, with a 403 or a 404. `GITHUB_TOKEN` cannot have that permission |
| The finalize files check the tag against the commit on the draft, and that this commit is on the default branch | Comparing with `github.sha` would refuse a good release that a later run picked up |
| A finalize file refuses a draft with assets when the commit the caller names in `built-sha` is not the released one. An empty `built-sha` means the run's own commit. The file cannot see what a job really built | A job that still builds from `github.sha` would put other code under the tag. Without `built-sha` such a late run stops before publishing |
| A repository's own job builds `${{ fromJSON(needs.prepare.outputs.outputs_json).sha }}`, never `github.sha`. It checks out the default branch with its history, stops unless that commit is in it, and only then switches to the commit | The assets must come from the commit the tag names, and the finalize files check the branch only after the job has run. This order means the job never runs unmerged code. Pass the same expression as `built-sha` in the commit that moves the finalize pin: an older pin has no such input, and the run fails at startup. `outputs_json` holds every release-please output, so this works with any pin of `release-prepare.yml`. A package that is not at the root reads `<path>--sha` |

The publish job runs in the `release` environment, because the App keys live
there. Where that environment has required reviewers, the publish waits for an
approval of its own, like the prepare and notify jobs.

### A run waiting for an approval

`release.yml` runs one at a time, and a run that waits for an approval keeps its
place. So a run nobody approved at `Prepare` would hold back every later one.
`workflow-templates/release-queue.yml` clears it: on each push to the default
branch it calls `cancel-waiting-releases.yml`, which cancels the older `Release`
runs still waiting at `Prepare`. The newest run then gets its turn, and needs an
approval like any other.

| Choice | Why |
| ------ | --- |
| Only a run whose one job is the prepare job, still waiting | It has not started a step, so there is no tag and no draft to lose. release-please reads the whole history, so the newer run picks up a merged release pull request |
| A run GitHub reports as `queued` counts too, when its prepare job is waiting | GitHub can show either status for a run that waits for an approval, and its documentation does not say when. The job's status is what tells it from a run about to start |
| A caller file of its own, not a job in `release.yml` | A job in `release.yml` waits in the same queue |
| `actions: write`, with no App key and no environment | Cancelling needs nothing more, and a job in the `release` environment would wait for an approval itself |
| Not `cancel-in-progress: true` | It would cancel a run whatever it is doing, also halfway through a publish |

What it does not solve:

- **A run waiting at the publish still holds the queue.** It has a tag and a
  draft, and cancelling it would strand them. Approve it, or reject it and clean
  up the draft. A run waiting at `Notify` holds it too: the release is published
  by then, so rejecting it only loses the dispatch to the consumers.
- **An approval can land while the run is being cancelled.** The run is read
  again just before the cancel, which leaves a moment. An approval in that moment
  can interrupt `Prepare`. If a cancelled run shows steps in its `Prepare` job,
  look for a tag or a draft release before you approve the next run.
- **A re-run is left alone**, because an earlier attempt may have made a draft.
  Approve or cancel it by hand.
- **A `release.yml` with a job that does not need `prepare` is never cleared**,
  because the run then has more than one job.

Copy the file only where `release.yml` calls `release-prepare.yml`: the job is
found by the name that file gives it. The baseline does not check for the copy.
Nothing moves its pin either, for the same reason as the release pins.

### Verifying a release

`gh release verify <tag>` checks the release attestation GitHub makes for an
immutable release, and `gh release verify-asset <tag> <file>` checks one
downloaded file against it. Neither needs any option.

An asset can carry a second attestation, made by the workflow that attested it.
`gh attestation verify <file> -R <owner/repo>` accepts it only when the signer
workflow lives in that same repository, so it passes for a file the repository's
own job attested (`m3l-groundwork`, `m3l-output-governor`) and **fails with a
misleading `verifying with issuer "sigstore.dev"` for a file `release-finalize.yml`
attested** (`m3l-design`), because that workflow is in `monte3l/.github`. Name the
signer:

```sh
gh attestation verify <file> -R monte3l/<repo> --signer-repo monte3l/.github
```

The commit inside this second attestation is the one the run was started for. It
is later than the tag's when a later run picked up the release, so do not pass
the tag's commit as `--source-digest`.

### One-time setup (an Owner)

| What | Value |
| ---- | ----- |
| The `monte3l-release` GitHub App, owned by the organization and installed on selected repositories (every repository today; add a new one) | Contents, Pull requests and Workflows write. Metadata read. Nothing else. Workflows is there for one case: see [Which commit is released](#which-commit-is-released) |
| Secret `RELEASE_APP_CLIENT_ID` of each repository's `release` environment | The App's client ID. Per repository, like `JANITOR_APP_CLIENT_ID`: an environment limited to `main`, which the shared release workflows declare on the jobs that make the token (a job that calls a reusable workflow cannot). `bin/env-secrets.sh set` writes it to every repository that has the environment. It is not an organization secret |
| Secret `RELEASE_APP_PRIVATE_KEY` of each repository's `release` environment | The App's private key, per repository like the client ID. Rotate it yearly like any other secret, with one `bin/env-secrets.sh set RELEASE_APP_PRIVATE_KEY` for all of them |
| Allowed actions | `googleapis/release-please-action@*` in the organization's allowed-actions list. Actions the shared workflows use that GitHub owns need nothing. Without the entry every `Release` run fails at startup with "is not allowed", and a run that failed that way cannot be re-run |
| Immutable releases | Organization settings, Repository, General, Releases. It affects future releases only. Every repository that releases publishes draft-first, so it is safe to turn on for all of them. A repository whose `release.yml` uploads an asset after publishing must not have it on, because an immutable release does not allow that |

For every **new** repository, an Owner also adds it to the `monte3l-release`
App's installation, and sets the two keys in its `release` environment
(`bin/new-repo.sh --kind` creates the environment). Both are checked and
neither is applied, because the App's private key can mint a token for every
repository in the installation: a repository whose workflows can read it can
act as the App across all of them, so giving it the key is a decision, not a
default. Without them the first release fails at the step that makes the
token, with an error that names neither. The order matters for a repository
that already releases: the shared workflows declare the environment only from the
pin that carries that change (`release: workflow pin age` reports a pin that
predates it), so move the pin first, set the keys in the environment, and only
then drop an organization secret of the same name. The App's `workflows`
permission has an order too: it is granted, and accepted on the installation,
before a pin moves to the shared workflows that ask for it. A token request for
a permission the installation lacks fails, and every release run stops there.

### Adopting in a repository

1. Copy the starter that matches the repository from `files/release-please/` to
   `release-please-config.json`, and `manifest.json` to
   `.release-please-manifest.json`. Set `bootstrap-sha` to the commit of the
   last release, so release-please does not release the history again, and the
   manifest to the current version.
2. Copy `workflow-templates/release.yml`, `release-queue.yml` and `commit-lint.yml`.
3. Set `notify` in `release.yml` to the repositories that consume this one.
4. Put any repository-specific job between `prepare` and `finalize`. A repository that ships a source tarball can use the `assets` block of `release.yml`: it refuses a released commit that is not on the default branch, checks the tag through the API with the token (so a private repository works), runs `git archive`, runs `scripts/release-sbom.mjs` if the repository has one (it writes `<tarball>.cdx.json`) and uploads to the draft. It attests nothing: `finalize` attests every asset on the draft by glob, and `actions/attest` takes one literal file for `sbom-path`, never a glob, which is why a spelled-out SBOM path broke releases. The SBOM is then a signed asset, not a predicate of the tarball. A repository that wants that keeps its own job and sets `attest: false`.
   - **Opt-in twice.** The job runs only when the repository variable `RELEASE_ASSETS` is `true`, so a copy made through Actions, New workflow, which keeps the `# sync:if assets` / `# sync:end` markers as comments and so contains the job, skips it and still publishes (`finalize` uses `!failure()` so that a skipped job does not skip it). It also needs a `.node-version` file. Set the variable, and drop the marker lines.
   - **No effect by itself.** `release` is `unmanaged` and `bin/lib/bootstrap.mjs` renders with no flags, so the `assets` flag reaches a repository only when a person copies the block.
5. Keep `exclude-paths` in a root package's configuration (the `plugin.json` and `simple.json` starters carry `.claude`, `.github`, `LICENSES` and `docs`). release-please releases a `fix:` or `feat:` commit, and a commit that changes only those paths would cut a release with nothing new in it. List the repository's other non-payload folders (`bin`, `tests`, `tools`) too. The `library.json` starter has none: its packages live under `packages/`, so a change outside them is not in any package.

| Starter | For | Tag |
| ------- | --- | --- |
| `plugin.json` | A Claude Code plugin: the version lives in `.claude-plugin/plugin.json` | `<name>--vX.Y.Z` |
| `simple.json` | A repository with no package manifest, such as `m3l-design` | `vX.Y.Z` |
| `library.json` | An npm package in `packages/` | `<package>@X.Y.Z` |

Tag formats are not unified on purpose. Each is read by something else: the
plugin form by Claude Code's dependency resolution, `vX.Y.Z` by
`sync-design.sh`, and the package form by npm tooling.

The `DCO sign-off` check is required and the release pull request's commit is
made by the App, so every release configuration carries a top-level `signoff`
with the App's identity, `monte3l-release[bot]
<333264726+monte3l-release[bot]@users.noreply.github.com>`. The email is the
commit author's, which is what the check compares. Without it the release pull
request cannot merge.

> [!IMPORTANT]
> A package published to npm registers the **caller's** file name as its
> trusted publisher, which is `release.yml` in the repository. npm does not look
> at the shared workflow's name, and renaming the caller breaks publishing.

> [!NOTE]
> `Commit lint` is a required check in the `main` ruleset. A repository that
> never reports it cannot merge, so a new repository copies the template before
> the ruleset is applied to it.

The shared workflows are pinned in each caller by full commit SHA like any
action, but nothing moves the pin. Dependabot moves a SHA pin only to a newer
tagged release, and this repository has no tags, so it never opens a pull
request for these pins. A change to them reaches a repository only when a person
moves its pin in a pull request, after `release: workflow pin age` reports it.

## README structure

Every `monte3l` repository's `README.md` follows one order, so a reader who
knows one knows them all. `files/README.md` is the skeleton to copy, and
`m3l-groundwork/README.md` is the worked example. Nothing checks it: it is a
convention a reviewer applies.

| Order | Section | What it holds |
| ----- | ------- | ------------- |
| 1 | Title and badges | Only badges for checks the repository really runs |
| 2 | Opening paragraph | What it is and what it does for the reader. At most one alert before Quickstart |
| 3 | Who is this for | Two or three bullets, each naming a reader and their problem |
| 4 | Quickstart | Prerequisites in one sentence, the shortest path to a first result, and what to do next |
| 5 | How it works | The concept, in prose |
| 6 | Reference sections | One table per thing a reader looks up |
| 7 | Requirements | Tools and versions, and where each is pinned |
| 8 | Working on this repo | The check commands, then Project docs: a link to every other doc in the repository |
| 9 | Versioning policy | Only for a repository that publishes releases |
| 10 | License | One line linking `LICENSE` |

A repository drops a section only when it has nothing to say there, and keeps
the order of the rest. Refer to another section with an anchor link, not with
its name in quotes. A script that reads a README by section name (for example
`m3l-prompt-optimizer`'s `doc-parity.mjs`) must change in the same commit as
the heading it reads.

## Repository standard

GitHub cannot inherit these, so the script only reports a missing file or
control (`DRIFT`, never applied). Each is a commit in the repository. The two
exceptions are the `env-janitor` branch policy and dropping an org-secret share, which
`--apply` sets because they are settings, not files. The
**Reported as** column is the label the script prints, and
`bin/doc-parity.mjs` fails when this table and the script disagree.

| Item | Reported as | Standard | Starting point |
| ---- | ----------- | -------- | -------------- |
| `CODEOWNERS` | `CODEOWNERS` | Required: GitHub asks the owners to review every pull request. The `main` ruleset no longer requires a code-owner approval, because an App cannot be a code owner and the Dependabot auto-merge App's approval must count | `files/CODEOWNERS` (`* @enri3l @giulmonte`) |
| `SECURITY.md` | `security policy` | Required in the repository itself, with an absolute advisory URL and an accepted-findings table: a repository that inherits the org default scores 4 on Scorecard's Security-Policy check | `files/SECURITY.md`; `m3l-groundwork/SECURITY.md` and `m3l-output-governor/SECURITY.md` are worked examples |
| Starter placeholders | `security policy: placeholders`, `README: placeholders` | The copy of `SECURITY.md` and of `README.md` has none of the `{...}` prompts of its starter left, and no `{repo}` token or starter comment. The prompts are read from the starter, so a new one is caught without editing the script, and a README's own braces (a JSON example, a template path) are never flagged. `bin/lib/leftover-placeholders.sh` does the comparison | `files/SECURITY.md`, `files/README.md` |
| Secret scan | `Secret scan config`, `Secret scan check` | `.betterleaks.toml` extends the default rules and holds the repository's own filters; a workflow with a job named `Secret scan` passes it with `--config` and fails without it. A missing file or workflow is drift. The `main` ruleset requires the check. See [Secret scan](#secret-scan) | `files/betterleaks.toml`, `workflow-templates/secret-scan.yml` |
| Dependency review config | `dependency review config` | `.github/dependency-review-config.yml`: the packages this repository exempts from the license check by package URL. `workflow-templates/dependency-review.yml` reads it (`config-file`) and fails without it, and the action also fails on an empty file, so it holds at least one key. The allowed licenses stay in the workflow, the same everywhere: an exemption in the workflow would make the copy differ from the template | `files/dependency-review-config.yml` |
| Line endings and editor | `line endings`, `editor config` | `.gitattributes` with `* text=auto eol=lf` (the starter also marks `*.woff2` binary, for the fonts a vendored design copy holds), and `.editorconfig` (utf-8, lf, 2 spaces, final newline). A repository that hashes raw bytes keeps `* -text` instead: see the note below | `files/gitattributes`, `files/editorconfig` |
| REUSE | `REUSE`, `REUSE check` | `REUSE.toml` plus `LICENSES/`, checked by `reuse lint` in CI, from any workflow. Required because every repository that vendors m3l-design ships its OFL-1.1 fonts next to MIT files. The copyright holder is `Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l` in `LICENSE` and `REUSE.toml`, and the README badge is the REUSE API one, so register the repository at api.reuse.software | `files/REUSE.toml`, `workflow-templates/reuse.yml` |
| ScanCode | `ScanCode check`, `ScanCode: last run` | A workflow running `aboutcode-org/scancode-action` with `check-compliance`, and a `policies.yml` listing every license the repository may contain. REUSE trusts what a file declares, so a copied third-party file with only a license notice passes `reuse lint` under the catch-all MIT entry. ScanCode reads the text and fails on any license the policy does not list. Not a required check in the `main` ruleset, because the action is still beta, so the last `push` run of its workflow is reported instead: a red run on `main` blocks nothing and is easy to miss. The action itself prints only counts (`MISSING: 1`), so the template adds a step that names each flagged file in the log and the job summary. A license that a file names only as data (a test string, a policy list) goes in `scancode-config.yml` by exact path, never by a wildcard. See [Why ScanCode and not the other scanners](#why-scancode-and-not-the-other-scanners) | `files/policies.yml`, `files/scancode-config.yml`, `workflow-templates/scancode.yml` |
| Claude Code plugin | `plugin: validate`, `plugin: metadata check`, `plugin: root CLAUDE.md`, `plugin: marketplace.json` | Only for a repository with `.claude-plugin/plugin.json`: a workflow runs `claude plugin validate --strict` and `check-plugin-metadata.mjs`, there is no `CLAUDE.md` at the root (keep it in `.claude/`), and the repository ships no `marketplace.json`. The rules and their reasons are in [Claude Code plugins](#claude-code-plugins) | `.claude/CLAUDE.md` |
| Claude Code hooks | `Claude settings: starter hooks` | `.claude/settings.json` wires every hook the starter wires, for the same events and tools, with no `if` or the starter's own `if`. A repository may group its matchers its own way, wire a hook more widely and add its own hooks, so the file is checked and never copied: each repository adds plugins and permissions the template sync would wipe. `disableAllHooks: true` is drift. With no `.claude/settings.json` the item is a `SKIP`. `bin/lib/hook-wiring.mjs` does the comparison, with matchers read as [Claude Code's hooks reference](https://code.claude.com/docs/en/hooks) describes them ("Matcher patterns") | `files/claude-settings.json` |
| Workflow lint | `workflow lint` | actionlint and zizmor on every change to a workflow, from any workflow | `workflow-templates/workflow-lint.yml` |
| Scorecard | `Scorecard workflow`, `Scorecard alerts` | Public repositories only. Open alerts are fixed or dismissed with a reason | `workflow-templates/scorecard.yml` |
| REUSE API | `REUSE API` | Public repositories only. Registered at api.reuse.software and `compliant` there, because the README's REUSE badge reads that service. An Owner registers it, and the script never applies it | [api.reuse.software/register](https://api.reuse.software/register) |
| OpenSSF Best Practices | `OpenSSF Best Practices` | Public repositories only, unless `openssf.json` exempts the repository with a reason. The project named by the README's bestpractices.dev badge reaches the `minimum` level (Silver) and 100% of the `minimum` Baseline level (3). Someone answers the criteria on the site, and the script never applies it | [bestpractices.dev](https://www.bestpractices.dev), answers kept in `.bestpractices.json` |
| DCO check | `DCO check` | Every non-merge commit in a pull request carries a `Signed-off-by:` trailer that matches its author or committer email. `DCO sign-off` is a required check in the `main` ruleset, so its job `name:` must stay `DCO sign-off` and the workflow must not filter by path | `workflow-templates/dco.yml` |
| PR labeler | `PR labeler` | A workflow runs `actions/labeler`, and `.github/labeler.yml` maps paths to labels. The four shared `area:*` labels come from `labels.json`; a label that is specific to the repository is created once by hand with `--color 554d50` | `workflow-templates/labeler.yml`, `files/labeler.yml` |
| Failure notice | `failure notice` | A workflow runs on `workflow_run` and posts a failed or timed-out default-branch run to Slack from the `slack-alerts` environment's `SLACK_ALERTS_WEBHOOK_URL`. The GitHub app for Slack cannot filter by conclusion, so this is the only way a channel gets failures without successes. See [Failure notice](#failure-notice) | `workflow-templates/failure-notice.yml` |
| Commit lint | `commit lint` | A pull request's title and every non-merge commit are Conventional Commits, because the release workflow reads them. The job `name:` is `Commit lint` and the workflow does not filter by path. It is a required check in the `main` ruleset: see [Releases](#releases) | `workflow-templates/commit-lint.yml` |
| Roadmap | `roadmap`, `roadmap: sections` | `ROADMAP.md` in the root or in `docs/`, with the sections Now, Next 12 months, Known limits, Unverified and What this project will not do, in that order, and a `reviewed:` date in its frontmatter, no two entries in one section with the same title, and only real `checked:` and `revisit:` dates (see [Entries](tracking.md#entries)). A heading may carry a qualifier (`## Now: the 1.x series`). Where each kind of item goes is in [Tracking work](tracking.md). Age is not judged here: re-read the file at each release | `files/ROADMAP.md` |
| Docs keep list | `docs: keep list` | Every Markdown file is on `docs-keep.json`: kept with a reason, not documentation, or listed by its exact path as leaving for the private space. A new file it does not name, such as a new decision record, is drift until someone decides where it lives. Skipped when node is missing or the file list is empty or too large to read. See [Docs keep list](#docs-keep-list) | `docs-keep.json` |
| Issue forms | `issue forms: org defaults` | No `.github/ISSUE_TEMPLATE/` of its own. GitHub gives a repository the org forms only when it has none, so one local file hides all of them, and with them the issue type that the forms set. `.github` holds the defaults, so it is skipped | The forms in `.github/ISSUE_TEMPLATE/` of this repository |
| Pull request template | `pull request template: org checklist` | Either no template of its own, so the org's applies, or one that keeps the org's three items: the sign-off (`git commit -s`), the Conventional Commit title and the regression test. A local template replaces the org's the way a local issue form does, so a repository may add its own checks but not drop these. Several templates in `.github/PULL_REQUEST_TEMPLATE/` replace it too. `.github` itself is skipped | `.github/pull_request_template.md` of this repository |
| Build output | `build output: dist not committed` | No `dist/` in the repository. Compiled output goes stale against `src/` and cannot be reviewed as a diff, and OpenSSF Baseline OSPS-QA-05.01 names generated executable artifacts. The package and the release assets are built in CI | `.gitignore` |
| Release config | `release: config`, `release: manifest` | `release-please-config.json` and `.release-please-manifest.json`, unless `release.json` exempts the repository | `files/release-please/` |
| Release workflow | `release: workflow` | `release.yml` calls `release-prepare.yml` and one of `release-finalize.yml` or `release-publish.yml`, each pinned to a full commit SHA | `workflow-templates/release.yml` |
| Release workflow pin | `release: workflow pin` | Each pinned SHA is a commit on `.github`'s default branch. A commit that lived only on a pull request branch, which a squash merge drops, fails every release that copied it | `workflow-templates/release.yml` |
| Release workflow pin age | `release: workflow pin age` | Each pinned SHA already contains the newest change to `release-prepare.yml`, `release-finalize.yml` and `release-publish.yml` on `.github`'s default branch. Nothing moves a pin: this repository has no tags for Dependabot to follow, so a pin that is behind stays behind until a person reviews the compare link the script prints and moves it. Skipped when the pin is not on the default branch, which `release: workflow pin` reports | `workflow-templates/release.yml` |
| Release App | `release: app installation`, `release: app secrets` | The repository is in the `monte3l-release` App's installation, and its own `release` environment, limited to `main`, holds `RELEASE_APP_CLIENT_ID` and `RELEASE_APP_PRIVATE_KEY`, with no organization secret of those names still reaching it. Checked for every repository that releases and for each one `release.json` lists under `appUsers` (`m3l-plugins`, which opens pin pull requests as the App). Never applied: see [Releases](#releases) | Installation settings of the App, and `bin/env-secrets.sh set NAME --repo REPO` |
| Immutable releases | `release: immutable releases` | Publishing a release locks its tag and assets. Turn it on for the whole organization | See [Releases](#releases) |
| Dependabot | `Dependabot` | `.github/dependabot.yml` with the `github-actions` ecosystem, a 7-day cooldown, and one `npm` entry per lockfile directory, none under the root `.github/` (1-day cooldown) | `files/dependabot.yml` |
| Dependabot lockfiles | `Dependabot: lockfile folders` | Every folder that holds a `package-lock.json`, `npm-shrinkwrap.json`, `pnpm-lock.yaml` or `yarn.lock` has an `npm` entry in `dependabot.yml`, by `directory` or a `directories` glob, or is listed with its reason in `dependabot-exemptions.json`. Security updates cover every lockfile either way; version updates need an entry, because `directory` is required. The `npm` ecosystem also covers pnpm and yarn. Skipped when the file list is too large to read. See [Audit scope](#audit-scope) | `files/dependabot.yml` |
| Dependabot groups | `Dependabot: grouped updates` | Every entry in `dependabot.yml` groups its patch and minor updates (`groups.minor-and-patch`), so a repository gets one pull request per entry a week. Commented-out entries do not count | `files/dependabot.yml` |
| Dependabot auto-merge | `Dependabot auto-merge` | A workflow calls `monte3l/.github`'s `dependabot-merge.yml`, pinned by SHA, and passes `DEPENDABOT_APP_PRIVATE_KEY` by name. See [Dependabot auto-merge](#dependabot-auto-merge) | `workflow-templates/dependabot-automerge.yml` |
| Merge queue triggers | `merge queue: required checks` | Every workflow that defines a job the `main` ruleset requires (its GitHub Actions checks, with the repository's own from `extra-required-checks.json`) has a `merge_group` trigger, or the merge queue waits for a check that never reports | `workflow-templates/verify.yml`, `dco.yml`, `commit-lint.yml`, `secret-scan.yml`, `dependency-review.yml`. |
| Node pin | `Node pin` | No workflow writes a version number after `node-version:`: use `node-version-file: .node-version` | `.node-version` |
| Node pin: active LTS | `Node pin: active LTS` | `.node-version` holds the major `node.json` calls `active`. Skipped for a repository with no `.node-version` | See [Node LTS policy](#node-lts-policy) |
| Node LTS lanes | `Node LTS lanes` | Some workflow has `node-version: lts/-K` for each Maintenance line in `node.json` whose end of life has not passed, `lts/-1` for the newest. Comment lines do not count. Skipped for a repository with no `.node-version` | See [Node LTS policy](#node-lts-policy) |
| Design system | `design system` | `design/README.md` records the version `design-system.json` pins | See [Design system](#design-system) |
| Repository description | `repository description` | Only for a repository in `projects.json`: the GitHub description is that file's `description`, word for word | `gh repo edit --description` |
| Repository topics | `repository topics` | Only for a repository in `projects.json`: the GitHub topics are that file's `topics`, in any order | `gh repo edit --add-topic` |
| Janitor: branch policy | `env-janitor: branch policy` | Only for a repository with `.github/environments.json`: the `env-janitor` environment deploys from `main` only. `--apply` adds `main` and never removes another policy | [Environment cleanup](#environment-cleanup) |
| Janitor: environment secrets | `env-janitor: environment secrets` | The `env-janitor` environment holds `JANITOR_APP_CLIENT_ID` and `JANITOR_APP_PRIVATE_KEY` (`blueprint/env-secrets.json`). The script prints the `bin/env-secrets.sh set` command for each missing one and never sets one | [Environment cleanup](#environment-cleanup) |
| Janitor: org secrets | `env-janitor: org secrets` | No organization secret of those names is shared with the repository or has a visibility other than `selected`, because an org secret reaches every workflow on every branch. `--apply` removes the repository from the list, and only once the environment holds both | [Environment cleanup](#environment-cleanup) |
| Janitor: secret references | `env-janitor: secret references` | Only `environments.yml` names the two secrets | `workflow-templates/environments.yml` |
| Docs deploy: branch policy | `docs-cloudflare: branch policy` | Only for a repository with a `docs-cloudflare` environment: it is limited to `main`. `--apply` adds `main` and never removes another policy. The environment secrets are not reported as in order while it does not | [Retired docs sites](#retired-docs-sites) |
| Docs deploy: environment secrets | `docs-cloudflare: environment secrets` | Only for a repository with a `docs-cloudflare` environment: it holds `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. The script prints the `bin/env-secrets.sh set` command for each missing one and never sets one | [Retired docs sites](#retired-docs-sites) |
| Docs deploy: org secrets | `docs-cloudflare: org secrets` | No organization secret of those names is shared with the repository or has a visibility other than `selected`. `--apply` removes the repository from the list, and only once the environment holds both | [Retired docs sites](#retired-docs-sites) |
| Docs deploy: secret references | `docs-cloudflare: secret references` | No workflow names the two Cloudflare secrets, because the deploy that read them is retired | [Retired docs sites](#retired-docs-sites) |
| Janitor: planner pin | `env-janitor: planner pin` | `environments.yml` pins an `m3l-groundwork` commit that is on `main` and contains the newest change to the planner's files. Trailing `main` is fine. `m3l-groundwork` itself is skipped | `workflow-templates/environments.yml` |
| Janitor: last run | `env-janitor: last run` | The last `environments.yml` run succeeded. A red run can also be real policy drift: read its job summary | Dispatch with `dry_run` on |
| Owner-only settings | `owner: secrets`, `owner: App installations`, `owner: code scanning default setup`, `owner: organization policy` | Settings a repository admin cannot judge, printed in every run as a `CHECK` line with how an owner checks them. Never drift and never applied, so the exit code does not change. The items above that read an App installation or a named secret do more where they apply; these cover the rest. See [Not covered](#not-covered) (tracker: M3L-119) | An organization owner, by hand |

The workflow items (workflow lint, REUSE check, Secret scan check, ScanCode
check, Scorecard) look for the control in the text of the repository's workflows, not for a file name: a
`reuse lint` step inside `verify.yml` counts, and a second workflow would only
duplicate it. The file items look for the file.

> [!NOTE]
> A repository whose `SHA256SUMS` covers raw bytes (`m3l-design`) must keep
> `.gitattributes` as `* -text`. The script only checks that the file exists,
> so copying `files/gitattributes` over it passes the check and breaks the
> checksums.

Rules the script cannot check, so a reviewer does:

- **Workflows:** top-level `permissions: {}` or read-only, widened per job;
  `persist-credentials: false` on every checkout; `timeout-minutes` and
  `concurrency` on every job; never `pull_request_target`; every action pinned
  to a SHA with a version comment.
- **Checks:** the required `verify` status comes from one fail-closed job
  that `needs` every lane (format, lint, build, test, and so on). Lanes are
  separate jobs, never a matrix, so a failure names its concern, and the job
  requires an explicit `success` from each lane, so a cancelled or skipped one
  fails it. Start from `workflow-templates/verify.yml`; `m3l-groundwork`'s
  `ci.yml` is the worked example.
- **Tool pins:** a CI tool lives in its own folder, `tools/<name>/` (`tools/ci`,
  `tools/deploy`, `tools/dev`), with a lockfile, and installs with
  `npm ci --ignore-scripts`. Never put it under the repository-root `.github/`:
  Dependabot's update job ends at `create_pull_request` with a 400 "invalid or
  unauthorized changes" there, so no bump PR is ever opened. A nested `.github`
  path works, but only the root one is affected. The cause is not confirmed by
  GitHub: see dependabot-core
  [#15237](https://github.com/dependabot/dependabot-core/issues/15237) and
  [#15721](https://github.com/dependabot/dependabot-core/issues/15721), both
  open. `bin/apply-repo-baseline.sh` reports an entry under `/.github` as
  `Dependabot` drift. If the tool needs its install scripts to run
  (a tool that downloads its own binary does), say so in `SECURITY.md` as an
  accepted risk. Node is pinned in `.node-version`, and no workflow writes a
  version number after `node-version:`: use `node-version-file: .node-version`.
  A lane that tracks the newest release on purpose may say `node-version: current`,
  and a Maintenance lane says `lts/-K` (see [Node LTS policy](#node-lts-policy)).
  The script checks this one. It looks for the lane anywhere in the workflows,
  not in the `needs` list of `verify`, so a reviewer checks that every lane is
  listed there: a lane left out reports OK and never gates a merge.
- **Secrets:** scope a secret to an environment where possible, give it an
  expiry of one year at most (rotate yearly if it cannot expire), and list it
  in the repository's `SECURITY.md`. The org `SECURITY.md` shows the table.
- **Publishing, for a repository that ships to a registry:** OIDC trusted
  publishing with no stored token, provenance, a build attestation, a
  CycloneDX SBOM, and an environment with two required reviewers gating the
  publish job. This is the repository's own job between the shared
  `prepare` and `finalize` (see [Releases](#releases)).
  `m3l-groundwork`'s `release.yml` and `docs/github-blueprint.md` are the
  reference implementation.

> [!NOTE]
> The `main` ruleset asks for one approval from someone with write access and
> an approval of the last push, and merges through a merge queue. With two
> owners, every person's pull request needs the other one; a patch or minor
> Dependabot update is approved by the auto-merge App, unless it updates a
> [sensitive tool or folder](#dependabot-auto-merge).
> Applying it changes the repository the moment `--apply` runs.

## Secret scan

`workflow-templates/secret-scan.yml` runs Betterleaks v2, the scanner chosen to
follow Gitleaks (see
[the decision](../knowledge/wiki/secret-scanning-betterleaks.md)). The `main`
ruleset requires its check. The workflow and its job are called
`Secret scan`, not after the tool, so the next change of scanner renames no check.

| Event | What it scans |
| --- | --- |
| Pull request | The pull request's own commits |
| Push to the default branch | The pushed commits, or the whole branch when there is no known commit before them |
| Weekly, and by hand | The full history of every branch and tag, with merge commits and commit messages |
| Merge queue | Nothing: it passes at once, because the pull request already passed |

- **The binary is pinned twice**, by version and by SHA-256, in `pins.json` and in
  both workflow files. The project publishes no action, so the job downloads the
  release archive and checks the digest before it unpacks it. Take the new digest
  from the release's `checksums.txt`, after its signature verifies.
- **A finding is listed by rule, file, line and commit only.** The matched text and
  the lines around it are never printed, because a run on a public repository is
  public and a nearby line can hold another secret.
- **Betterleaks loads no config by itself.** The workflow names `.betterleaks.toml`
  and fails without it, so copy the two together.
- **A false alarm gets a `filter` in `.betterleaks.toml`**, tied to its path and to
  the SHA-256 of the value. A local run with `--redact --output report.json`
  gives it as `match.fingerprint`; the workflow publishes no report. This
  repository's own file is an example. A repository that adopts the scan should
  run it over its full history first, because the weekly run reports old findings
  that a pull request never shows.

Every repository needs both files, so a missing one is drift: `Secret scan config`
asks for `.betterleaks.toml`, and `Secret scan check` for a workflow with a job
named `Secret scan` that passes it. Neither compares the content, because each
repository keeps its own filters.

## Failure notice

`workflow-templates/failure-notice.yml` posts one line to Slack when a workflow
on the default branch fails or times out. It exists because the GitHub app for
Slack filters a workflow subscription by name, event, branch and actor, and has
no filter for the conclusion: a subscription posts every run.

| Part | Rule |
| ---- | ---- |
| Trigger | `workflow_run` of every workflow (`workflows: ["*"]`, a glob that GitHub's pattern rules allow but its docs show no example of), `completed`, default branch only. The job skips its own workflow name and any run whose head repository is not this one: the `branches` filter reads the run's branch name, so a fork's own `main` would pass it |
| Secret | `SLACK_ALERTS_WEBHOOK_URL`, an incoming webhook of the channel, in the `slack-alerts` environment limited to `main` (`blueprint/env-secrets.json`, set with `bin/env-secrets.sh`). With no secret the job posts nothing and succeeds, so a new repository is not noisy |
| Message | Conclusion, repository, workflow name, event and run URL. Never log text, a commit message or a pull request title. The channel is private, but this repository is public and its run log shows only that the step ran |
| Event data | Reaches the script only through `env:` and `jq --arg`, never inside the script text, because a workflow name or branch is chosen by whoever edits the repository |
| Action | None: `curl` posts the webhook, so there is no third-party pin to keep |
| zizmor | The `dangerous-triggers` audit flags every `workflow_run`, so the trigger line carries `# zizmor: ignore[dangerous-triggers]` and a comment saying why: the audit's risk is code from the triggering pull request running with secrets, and this workflow has no checkout. An adopting repository keeps the comment, or its `Workflow lint` fails |

> [!NOTE]
> A `workflow_run` workflow runs from the default branch's copy of the file, so
> a change to it takes effect only after it merges. Test the `["*"]` pattern in
> one repository before adopting it everywhere.

## Dependabot auto-merge

`.github/workflows/dependabot-merge.yml` is a shared workflow that approves
a Dependabot pull request and turns on native auto-merge, so patch and minor
updates land without a person, except those to a few sensitive tools and
folders. GitHub still merges only once the `main` ruleset is satisfied, so an
update whose checks fail stays open. Each repository calls it from a small
workflow of its own.

| Part | Rule |
| ---- | ---- |
| Volume | Each `dependabot.yml` entry groups patch and minor updates (`groups.minor-and-patch`, see `files/dependabot.yml`), so a repository gets about one pull request per entry each week. A major update stays a pull request of its own |
| Who counts as Dependabot | The account that opened the pull request (`pull_request.user.login`) and the one whose open or push started the run (`sender.login`) are both `dependabot[bot]`, never `github.actor`, which a re-run changes. The branch is in the same repository (no fork) and targets the default branch. Every commit is authored by `dependabot[bot]`, committed by GitHub (`web-flow`) and carries a signature GitHub verified, because an author field alone can be set by anyone. The approval and the auto-merge are tied to the head commit the run checked, so a push in between makes both fail. A person who pushes to the branch turns it back into a person's pull request |
| Update type | `dependabot/fetch-metadata` reads the metadata block of Dependabot's commit message. Patch and minor are approved. Major, or a type it cannot read, gets the `major-update` label (`labels.json`) and auto-merge turned off |
| Sensitive tools | An update to `anthropics/claude-code-action`, `@anthropic-ai/claude-code`, `@vscode/vsce` or `ovsx` waits for a person, even a patch or minor one (tracker: M3L-444, M3L-449). These tools publish extensions or can receive an access token, so a hijacked release could do real harm. The names come from the `dependency-names` output of `fetch-metadata`. A grouped pull request that includes one waits as a whole, and so does one whose names cannot be read. Auto-merge is turned off and a notice on the run says why. There is no label, because `major-update` would be wrong for a patch. The list is `SENSITIVE_TOOLS` in the workflow |
| Sensitive folders | An update to any package in `tools/release`, `tools/publish-vscode` or `tools/sign-in` waits for a person in the same way (tracker: M3L-477), because those packages run where a package is published or a token is handled. A folder matches at any depth, so a template's copy counts too. Each folder keeps its own lockfile and its own `dependabot.yml` entry: with a lockfile shared at the root, an update could change only that file, and the rule would not see the folder. The folders come from the files GitHub lists as changed, not from the pull request's title, text or branch name. An update that also touches other folders waits as a whole, and so does one whose files cannot be read or that changes 100 or more. The list is `SENSITIVE_FOLDERS` in the workflow. Put a new tool that publishes or handles a token in one of these folders, or add its folder there |
| Pin | Each caller pins the shared workflow by commit SHA, so a changed rule reaches a repository only when its pin moves. The template sync ignores a difference in pins or comments only, so it does not deliver one: after a change here merges, move the pin in the template and in this repository's own caller, then in each repository by pull request |
| Trigger | `pull_request` only, with a read-only `GITHUB_TOKEN`. No step checks out or runs code from the pull request, so `pull_request_target` is never needed |
| Concurrency | One run per pull request; a newer push cancels the older run, so two runs never race to turn auto-merge on and off |
| Identity | A GitHub App, because a Dependabot run's `GITHUB_TOKEN` is read-only, an approval by `GITHUB_TOKEN` needs the org setting `actions.json` keeps off, and a merge by `GITHUB_TOKEN` starts no `push` workflow. Its token is scoped to the one repository and to contents (merge), pull requests (approve) and workflows (a `github-actions` update changes workflow files) |
| Secrets | `DEPENDABOT_APP_CLIENT_ID` and `DEPENDABOT_APP_PRIVATE_KEY` are **organization Dependabot secrets** with access for all repositories. A run that Dependabot starts reads Dependabot secrets only, never Actions or environment secrets, and access for all repositories covers a new one with no step |
| DCO | No change: `dco.yml` already skips a commit when both the pull request and the commit are Dependabot's |
| Up to date | A required up-to-date branch left every other pull request behind after each merge, and an update-branch commit is not Dependabot's. The `main` ruleset uses a merge queue instead (`merge_queue`, squash, all green): it tests each pull request on top of the latest default branch, with no rebase. Each workflow that runs a required check listens to `merge_group` (`merge queue: required checks`). `DCO sign-off`, `Commit lint`, `Secret scan` and `Dependency Review` pass at once there, because the queue takes a pull request only after they passed on it; `verify` runs in full. CodeQL default setup never reports on a merge-queue commit, so CodeQL is not a required check: the `code_scanning` rule (merge protection) blocks a pull request on a new alert of error severity or high or critical security severity before it can join the queue. GitHub [does not apply that rule](https://docs.github.com/en/code-security/concepts/code-scanning/merge-protection#exceptions-and-limitations) to a Dependabot pull request that default setup analyzes, so an alert there does not stop the merge |

### One-time setup (an Owner)

1. Create an organization GitHub App (Settings, Developer settings, GitHub
   Apps): no webhook, installable on this account only, with repository
   permissions Contents, Pull requests and Workflows set to read and write and
   nothing else.
2. Note its client ID, generate a private key, and install it on all
   repositories, so a new repository is covered.
3. Add the two organization Dependabot secrets (Settings, Secrets and
   variables, Dependabot) with repository access set to all repositories.

> [!IMPORTANT]
> The App's approval must count as the one approval the `main` ruleset asks
> for, which is why `require_code_owner_review` is off: an App cannot be a code
> owner. Turn the ruleset on in one repository first, and check that a patch
> update merges through the queue, before every other repository gets
> `--apply`. CodeQL does not gate a Dependabot pull request: merge protection
> does not apply to it, or to the queue. Pushes to `main` are still scanned, so
> an alert that lands still shows in the Security tab.

### Rolling out

1. Merge the template's required-check changes first: the template sync opens
   the pull requests for managed copies, and a repository's own `verify.yml`
   needs `merge_group` by hand. `merge queue: required checks` reports the
   ones left.
2. Then `--apply` the ruleset and `allow_auto_merge` per repository. A ruleset
   with a merge queue in a repository whose checks do not listen to
   `merge_group` stops every merge, so `--apply` leaves the `main` ruleset
   alone (and reports it) while `merge queue: required checks` is drift. A
   private repository's ruleset leaves the merge queue out, because its plan
   may not have one, and requires an up-to-date branch instead, because nothing
   else tests the change on top of the latest `main` (tracker: M3L-448).

## Why ScanCode and not the other scanners

REUSE records what a file declares. It cannot tell that a file says something
else. ScanCode reads the license text inside each file, so it fills that gap.
The other tools in the same space overlap checks the repositories already run.

| Tool | Overlaps with | Decision |
| ---- | ------------- | -------- |
| license-eye `header` | `reuse lint`. It cannot annotate files without comment syntax (the `.woff2` fonts) and its docs do not cover `REUSE.toml` | Not used |
| license-eye `dependency` | `dependency-review.yml`, which already enforces an `allow-licenses` list on every pull request. Every repository has no runtime dependencies | Not used |
| ORT | `dependency-review.yml` for licenses, Dependabot and OSV for advisories. It needs about 5 GiB of heap, and its action pulls rules from `ort-config` on `main` | Not used |
| ScanCode | Nothing: no other check reads license text inside files | `workflow-templates/scancode.yml` |

The action is in beta (`v0.1`), so `ScanCode` is not in the `main` ruleset's
required checks. It pins its ScanCode.io image by digest. Add `ScanCode` to the
ruleset only after a release marks it stable and a few weeks of runs show no
false positives.

The policy is an allowlist: `compliance-fail-level: MISSING` fails on a license
the repository's `policies.yml` does not list. Add a license there only after
checking that the project can accept its terms, as for `dependency-review.yml`.

## Scorecard findings

`scorecard.yml` publishes its findings as Code Scanning alerts. The script
lists every open one as `DRIFT`, so an alert is either fixed or dismissed with
a reason, never left open.

| Check | Resolution |
| ----- | ---------- |
| Security-Policy | Fix it: the repository's own `SECURITY.md` with an absolute advisory URL |
| CII-Best-Practices | Fix it, for a code repository: register at bestpractices.dev, reach the `minimum` in `openssf.json` (Silver and Baseline 3), add the badge to the README title block, keep the answers in `.bestpractices.json`. `REUSE.toml`'s `**` catch-all already covers that file, so it needs no entry of its own. A repository that publishes no releases or packages (`.github`) dismisses it as not applicable and is listed under `exempt` in `openssf.json`. Reference: `m3l-groundwork` |
| Code-Review | Dismiss it only while the score still climbs after the `main` ruleset's adoption. Every PR since needs an approval, so it self-corrects. Re-check at 10 |
| Branch-Protection (8) | Dismiss it. The two-approval tier needs a standing bypass with two org members, and the empty bypass list is deliberate. The 8 relies on the merge queue: the `main` ruleset does not require an up-to-date branch, and Scorecard has counted a required queue as one since `v5.7.0`. Without that credit the score is 5, so at 5 check the queue rule first |
| Pinned-Dependencies | Fix it: pin an action to a full commit SHA, and a package install to a hash or a lockfile. Since `v5.7.0` Scorecard also accepts an action's tag when it belongs to an immutable release, and the standard does not follow: `actions.json` requires SHA pins, so GitHub refuses to run a workflow that uses a tag |
| Signed-Releases | Fix it: turn on immutable releases (see [Releases](#releases) for the repositories that cannot), which covers later releases only. Since `v5.7.0` each immutable release that has an asset scores 10. Keep attaching the attestation bundle too: GitHub's own attestation shows that a release has not changed since it was published, and the bundle shows which workflow built its files |
| Maintained | Dismiss it. It is time-based and clears 90 days after the repository's creation |
| Fuzzing | Dismiss it when the repository has no parser of untrusted input, and say what its inputs are instead |

Dismiss as **won't fix**, with a comment that names the reason and the PR that
documented it:

```sh
gh api -X PATCH repos/monte3l/REPO/code-scanning/alerts/N \
  -f state=dismissed -f dismissed_reason="won't fix" \
  -f dismissed_comment="Reason. See SECURITY.md (PR #N)."
```

The reason lives in an `## Accepted OpenSSF Scorecard findings` section of the
repository's `SECURITY.md`: a table of Check, Score and Why it stays, as in
`m3l-output-governor`. Do not turn a dismissed finding into a standing bypass.

A **new public repository gets several alerts on its first run**: Maintained and
Fuzzing, for example, cannot pass for a repository with no history, and
BranchProtection can show up from the scan that ran before the ruleset was
applied. That is expected, not a defect of `bin/new-repo.sh`. The `SECURITY.md`
starter already has the section to list them in.

## Audit scope

Three rules keep the dependency checks readable. The script checks only the
third one (`Dependabot: lockfile folders`); the first two are conventions.

| Rule | Why |
| ---- | --- |
| A release audits production dependencies only. The audit of every dependency, development ones included, runs on a schedule and opens an issue labelled `freshness` | A release blocked by an advisory in a development-only dependency stopped a release once, and the advisory was later withdrawn. A scheduled audit still finds the finding without holding a release for it |
| Each pnpm `overrides` entry (in `pnpm-workspace.yaml` or `package.json`) carries a comment with its reason and the advisory or issue id it works around | An override has no expiry: without the reason nobody can tell when it is safe to drop. Dependabot's documentation says nothing about `overrides`, so this is a convention, not a documented rule |
| A lockfile folder without an `npm` entry in `dependabot.yml` is listed in `dependabot-exemptions.json` with the reason | Security updates still cover the lockfile, but version updates need an entry |

## Test reports

In CI, Vitest turns on its `github-actions` reporter, and that reporter's job
summary appends one totals-only block for every Vitest process. A job that runs
the unit suite and the end-to-end suite, where those tests run `pnpm verify` in
generated projects, ends up with a stack of identical blocks that say nothing
about what failed or what is slow. A repository whose tests run on Vitest uses
the `vitest-summary.mjs` reporter instead: one block per run, titled by what it
is. `m3l-groundwork` owns it (tracker: M3L-315).

The groundwork bootstrap writes it to `tools/ci/vitest-summary.mjs`. List it in
`vitest.config.ts`. Setting `reporters` turns the automatic `github-actions`
reporter off, so it is listed again with its summary off, which keeps the pull
request annotations:

```ts
reporters: [
  "default",
  ["github-actions", { jobSummary: { enabled: false } }],
  ["./tools/ci/vitest-summary.mjs", { label: "unit + coverage" }],
],
```

The label is the `label` option, else `VITEST_SUMMARY_LABEL`, else taken from
the config file name (`vitest.e2e.config.ts` is `e2e`), else `tests`. A
repository with a second config lists the reporter in that config too.

| Part of the block | What it shows | Shown |
| ----------------- | ------------- | ----- |
| Status table | The result, files, tests that ran, skipped, todo, flaky, duration, and the four coverage metrics when coverage ran. A coverage metric under its floor is bold with its floor beside it | Always |
| Failures | One `[!WARNING]` with the count, then each failed test linked to its line, with the message and diff cut to 20 lines. Errors outside a test (an unhandled rejection, a file that failed to load) are listed the same way. At most 20, then a line that says how many are in the job log | When something failed |
| Slowest tests, slowest files | The five slowest of each | Collapsed |
| Skipped and todo, flaky | Each one by name, with the retries a flaky test used | Collapsed, when there are any |
| Below threshold per file | The files under a `perFile` coverage floor, worst first | Collapsed, when there are any |
| Nested runs | One row per Vitest run started by a test, with a failed run's failures under the table | Collapsed, when there are any |

A run that passes its tests but misses a coverage floor is **Below threshold**,
not **Passed**, because the step fails.

**Nested runs.** The top-level run sends every process it starts to a scratch
summary file, through `GITHUB_STEP_SUMMARY` and `VITEST_SUMMARY_NESTED_DIR`, so
only this reporter writes to the real summary. A nested run that loads the
reporter leaves a JSON fragment there instead, and the top-level run lists it.
A nested run that does not load it writes to the scratch file, which is
discarded. Nothing changes when `GITHUB_STEP_SUMMARY` is unset, so a local run
and the pre-push hook are untouched.

**Design.** The Markdown follows [m3l-design](#design-system), and its test
holds that: every status is a bold word beside a text glyph with its own shape
(`✓ Passed`, `✕ Failed`, `⚠︎ Interrupted`, `ⓘ Skipped`), because the design's
SVG glyphs do not survive a job summary, and the colour emoji it avoids are not
used. There is no italic text, at most one alert and never `[!CAUTION]`, and
every number column is right-aligned. A report over 900 KiB keeps the table and
drops the details, since GitHub caps a step summary at 1 MiB.

The groundwork `--update` keeps a copy current. It is not a starter here, so
neither `bootstrap.json` nor the template sync writes it, and two sources cannot
hand out two versions of it.

## Claude Code plugins

Every plugin the organization publishes is listed in one marketplace,
[`monte3l/m3l-plugins`](https://github.com/monte3l/m3l-plugins). Its name is
`monte3l`, so a plugin installs as `<plugin>@monte3l`. A plugin repository does
not run a marketplace of its own: Claude Code allows one marketplace per name,
and a second one splits each plugin's install id.

| Rule | Why |
| ---- | --- |
| The plugin repository ships no `marketplace.json` | One marketplace, one install id per plugin |
| `version` lives only in `.claude-plugin/plugin.json`, and is bumped on every release | Claude Code treats a set `version` as the update signal, so an unbumped version means users never update. The catalog entry carries none, so the two cannot disagree |
| A release is a tag `<name>--vX.Y.Z`, the form `claude plugin tag` uses, created by the shared release workflow | The tags ruleset and immutable releases stop the tag from moving, and the catalog pins it. `m3l-groundwork` is the exception: its plugin version mirrors the CLI, so its tag is `@monte3l/groundwork@X.Y.Z` |
| The README's Quickstart, Settings and Manage sections give every command as both `claude plugin …` and `/plugin …` | Users install from a shell script or from a session, and should not have to translate. A plugin with `userConfig` options lists them in Settings with the ways to set them, and never shows a secret passed on the command line |
| `claude plugin validate --strict .` runs in the repository's `verify` | A manifest error should fail before a release, not after |
| `tools/ci/check-plugin-metadata.mjs` (the starter `files/check-plugin-metadata.mjs`, never in the plugin root's `bin/`) runs in the repository's `verify`, with `GH_TOKEN: ${{ github.token }}`: `description` equals the GitHub description, and `keywords`, if set, equal the GitHub topics | A plugin's top-level `bin/` is not a place for CI tools. The plugins reference says of it: "Files here are on the Bash tool's PATH while the plugin is enabled, so Claude runs them as bare commands. claude.ai and Cowork don't install a plugin that has this directory". A CI script there would be on every user's PATH, and a plugin with the directory does not install on claude.ai. The baseline item looks for the file name in a workflow, so any folder outside `bin/` satisfies it. Claude Code's plugin reference makes `description`, `keywords` and `author` optional and ties none of them to GitHub, so `validate` cannot catch a manifest that drifted from the repository, the org site and the catalog entry. Four such fixes landed after the merge. The check compares with the live repository: change the GitHub setting first (`gh repo edit`), then the manifest, then re-run the check. The baseline already holds the GitHub side to `projects.json`. The template sync refreshes a copy at `tools/ci/` that falls behind the starter, see [Starters](#starters) |
| `author` is `{ "name": "Enrico Lionello" }`, and `keywords` is set | Guidance, not checked. `author.name` is the only required part of `author`; the other plugins carry just the name, and one adds an email. `keywords` is discovery tags, and a set that equals the topics gives search the same words everywhere |
| No `CLAUDE.md` at the plugin root; keep it in `.claude/` | `validate --strict` warns about a root `CLAUDE.md`, and Claude Code does not load it from a plugin |
| Listing is a pull request to `m3l-plugins` that adds an entry pinned to the tag and its full commit SHA, with a `homepage` on `monte3l.com` and a `description` identical to `plugin.json` | `bin/check-catalog.mjs` fails the pull request otherwise |
| An entry's `source` is `url` or `git-subdir` with a full `https://github.com/` URL | The `github` source type and `owner/repo` shorthand clone over SSH, which fails for anyone without a GitHub key |

> [!IMPORTANT]
> A release does not reach users when the tag is pushed. It reaches them when
> the pin in `m3l-plugins` moves, which is a pull request there. Its daily
> `pins` workflow opens an issue when a pin is stale, and
> `node bin/bump-pins.mjs --apply` rewrites it.

The managed settings below allow `monte3l/m3l-plugins` and register it as
`monte3l`. A plugin listed anywhere else is blocked on a managed machine.

## Claude Code guards

`m3l-groundwork` is the source of truth for the hooks that keep a Claude Code
session inside the org's rules. Copy them, never link them, and keep each copy
identical apart from its header, as `repair-core-bare.mjs` does.

| Hook | Blocks | Needs |
| ---- | ------ | ----- |
| `guard-secret-writes.mjs` | A write (`Write`, `Edit`, `NotebookEdit`) that puts a real secret on disk | Node only; from the groundwork bootstrap, see [Other guards](#other-guards) |
| `guard-double-background.mjs` | A Bash call that backgrounds a command twice (`run_in_background` plus `&` or `nohup`) | Node only; from the groundwork bootstrap |
| `guard-shell-portability.mjs` | A Bash call that is certain to fail in zsh or on macOS (see [Shell portability guard](#shell-portability-guard)) | Node only; from groundwork's `harness-extras` pack |
| `guard-git-push-signed.mjs` | A `git push` with an unsigned outgoing commit, where signing is on | `bin/lib/signed-range.mjs` or `.claude/hooks/lib/signed-range.mjs`; both from the groundwork bootstrap |
| `require-signoff.sh` | A `git commit` without `-s` | `jq` or `perl`; the starter `files/require-signoff.sh`, see [Sign-off guard](#sign-off-guard) |
| `guard-shared-checkout.mjs` | An edit, a `git commit` or a new branch in a repository's main checkout | Node only; the starter `files/guard-shared-checkout.mjs`, see [Worktree guard](#worktree-guard) |

Every `main` ruleset requires signed commits and the org asks for a DCO
sign-off, so the hooks catch a rejected push before it happens. The script checks
them only in a repository that has `.claude/settings.json` (`Claude settings:
starter hooks`, a `SKIP` without one): whether a repository runs Claude Code is
its own decision. The item checks that each hook is wired, not its
`onFailure`.

A hook that can block sets `"onFailure": "block"` next to its `timeout`. Claude
Code treats a hook that cannot start, times out or exits with any code but 0 or
2 as a non-blocking error and lets the call through, so without it a crashed
guard allows everything. A hook that only asks may leave it out. A hook that
can answer `deny` (`guard-public-issues.mjs` exits 2 on a per-repository drift
line) counts as one that can block, though it also asks.
`tests/harness-settings.test.mjs` fails for a hook in this repository's
`settings.json` that does neither, and lists the two that only ask.

### Sign-off guard

`require-signoff.sh` blocks `git commit` without `-s` (also behind `git -C`,
`git -c` and `env`) and fails closed without `jq`. The sign-off is a deliberate
act, so the hook blocks the commit and never adds the trailer for you. The DCO
check stays the real gate: a local hook can be skipped.

The file is a starter: a new repository gets it from `bootstrap.json`, and the
template sync refreshes a copy that is an older version of it (`sync.json`).
A new repository already has it wired, through `files/claude-settings.json`; the rest of this section is for an existing one. Wire it in the existing `Bash` matcher of `.claude/settings.json`, run through
`bash` so the entry does not depend on the file being executable, which neither
the bootstrap nor the sync sets:

```json
{
  "type": "command",
  "command": "bash \"$CLAUDE_PROJECT_DIR/.claude/hooks/require-signoff.sh\"",
  "timeout": 30,
  "onFailure": "block"
}
```

`tests/harness-starter.test.mjs` keeps the starter identical to this
repository's own hook, and `tests/harness-signoff.test.mjs` runs it.

### Other guards

`guard-secret-writes.mjs`, `guard-double-background.mjs`,
`guard-shell-portability.mjs` and `guard-git-push-signed.mjs`, with
`signed-range.mjs` (the helper of the push guard), are not starters here:
`m3l-groundwork` owns them (tracker: M3L-315). Its bootstrap writes and wires
them, and its `--update` keeps them current; this repository neither bootstraps
nor syncs them, so two sources cannot hand out two versions. The helper lives in
`bin/lib/`, or at `.claude/hooks/lib/` where a repository whose root is a plugin
has no `bin/`. `files/claude-settings.json` wires only the two org hooks, so a
new repository never names a script it does not have yet. A repository that
wires one by hand puts it in
`.claude/settings.json`: the secret guard inside a `Write|Edit|NotebookEdit`
matcher (a notebook edit names its file `notebook_path` and carries
`new_source`, which the guard reads like `file_path` and `content`), the other
three inside `Bash`. The secret guard also checks a `Bash` command, as a best-effort text check that
blocks when in doubt (a dotenv name in a write, a command it cannot read that could
write, a token literal in a write), so wire the same entry under `Bash` as well.

```json
{
  "type": "command",
  "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/guard-secret-writes.mjs\"",
  "timeout": 30,
  "onFailure": "block"
}
```

Use the same entry with `guard-double-background.mjs`,
`guard-shell-portability.mjs` or `guard-git-push-signed.mjs` for the three
`Bash` hooks.

A guard that can block fails closed: a payload it cannot read as JSON, or one
that is not an object (`null`, a number, a string, `true` or an array such as `[]`),
exits 2 with `could not read the hook payload`.
`onFailure: "block"` covers a crash but not a deliberate `exit 0`, and `0` means
allow. The push guard keeps one documented exception: when it cannot work out
the outgoing range it lets the push go, because the `main` ruleset requires
signed commits anyway. `tests/harness-guards-fail-closed.test.mjs` runs all
four.

Failing closed has a cost: three of the guards run on every `Bash` call and the
fourth on every file write, so if Claude Code stopped sending a JSON object on
stdin, all of those calls would be refused, and the secret guard would also
refuse the edit that repairs a hook. Only an unreadable payload blocks. An
object whose fields changed is judged by the fields it has, as before, so a
renamed field does not lock a session. To get out, remove the entry from
`.claude/settings.json` with an editor in a terminal, outside Claude Code.
After a Claude Code upgrade, try one repository before the sync pull requests
for the others are merged: the sync opens one per repository, and a repository
whose copy is custom is never touched.

These guards are local, best-effort checks on the command or the text Claude
Code is about to run, not a security boundary. They read the command line, so a
command built at run time (a variable, a sourced script) or a secret split over
several lines can get past them; the signed-commits ruleset, `Secret scan` and
the DCO check are what hold. A change to what a guard detects goes through the starter,
so every copy gets it.

What the guards read, so a change to them can be judged:

- **Push guard.** It reads a command line the way a shell does: a push inside
  `&&`, `|`, a subshell, `$(...)` or `bash -c` counts, `git -C DIR` and a literal
  `cd DIR` before it name the repository, and the refs a refspec names
  (`HEAD:refs/heads/x`, `+branch`, `--all`) are what it vets, not only `HEAD`. A
  push option whose value looks like a flag (`-o -n`) is not a dry run. A long
  option is read by its unique prefix as git does (`--mir`, `--dry`), and one the
  guard does not know vets every branch. A plain tag ref sent to a tag
  (`refs/tags/v1`, `refs/tags/v1:refs/tags/x`), and a deletion, are not vetted;
  any other destination, a branch or a bare name such as `main` that git matches
  against the remote's refs, and any source that is a revision (`refs/tags/v1~1`),
  is vetted as its commit. A command word that is an expansion (`$G push`,
  `sudo $G push`, `env X=1 $G push`, a backtick) is read as a possible git; an
  expansion that is only an argument is not. Git runs only in the repository the
  hook runs in, its worktrees and `CLAUDE_PROJECT_DIR`, and with `gpg.program`,
  `core.fsmonitor` and the other program settings of the repository overridden,
  because a repository's own config can name programs git then runs. A push from
  another real directory goes unvetted here, like a range the guard cannot work
  out; the signed-commits ruleset holds. A directory that cannot be placed is not
  "somewhere else": a `-C` or `cd` operand built at run time (`"$W"`, `$(...)`, a
  backtick, `~`) or one that is no directory makes the guard vet the hook's own
  repository for it. Two coarse rules fail towards vetting where a push cannot be
  read, each counting as a push of every branch, so the guard blocks only if some
  branch holds an unsigned commit that is not yet pushed: a line with a shell
  (`sh`, `bash`, `zsh`, `dash`, `ksh`) or `xargs` in it that also has the words
  `git` and `push` anywhere (`echo 'git push' | sh`, `xargs -I{} sh -c {}`), and a
  redirection or `{fd}` word where git's subcommand or a push's operand belongs
  (`git 2>/dev/null push`, `git push >/dev/null 2>&1`). They keep no state per
  pipeline and read no operand, on purpose: every attempt to follow where a
  script comes from found another shape. `echo foo | sh -c 'ls'`,
  `cat x | xargs ls` have no `git` and `push` together, and `git status 2>&1`
  has its redirection after the subcommand, not in its place, so they pass. Not
  covered: a command built so that no text of it says git (a
  sourced script, a variable holding a whole command, `eval "$X"`), a shell fed a
  script that does not spell out `git push`, an expansion used as the subcommand
  (`git $S origin`), and an expansion after `sudo -u USER`, whose user name is
  read as the command. The guard is best-effort: the signed-commits ruleset on the
  remote is what holds.
- **Secret guard.** The keys it reads are `NPM_TOKEN`, `GITHUB_TOKEN`, `GH_TOKEN`, the three
  `AWS_*` ones and `API_KEY`. A name that only contains one (`MY_API_KEY`) is not matched: a
  project that needs one adds it to `SECRET_KEYS`, which makes its copy custom, so
  `template-sync` stops refreshing it. A key may be quoted (`"NPM_TOKEN": "..."`) and in
  any case; a key in backticks is prose about it. The value is the quoted string, or the run
  up to a space, comma or bracket. It is a placeholder only when it is only dots, starts with a reference (`${X}`, `$X`,
  `process.env.X`, `os.environ[...]`, `ENV[...]`, `getenv(...)`, `secrets.X`) or
  has a marker word set off by a delimiter (`your_token`, `example-key`); a
  marker inside a longer run (`s3cr3tfake...`) does not make a real value one.
  A lookup is a placeholder only for itself: a literal default after it
  (`os.environ.get("X", "<token>")`, `getenv("X") || "<token>"`,
  `process.env.X ?? '<token>'`, `${X:-<token>}`) is read as a value too, and a
  value that only starts like a lookup (`ENV-<token>`, `getenv-<token>`,
  `env.<token>`) is a value, not a lookup, and so is a closed reference with more
  value stuck to it (`${X}"<token>"`). A literal after a default operator
  (`|| "<token>"`, `?? '<token>'`, `or "<token>"`) is read after a reference or a
  plain value. A JavaScript template literal's interpolation of names and numbers
  (`${randomToken()}`, `${makeToken(32)}`, `${tokens.make(len, kind)}`,
  `${process.env.NPM_TOKEN}`) is a reference too, so test code that builds a token at run
  time is not refused. The body must match a strict grammar: a path of names, called
  or not with names and numbers, where a name has at most 32 characters (letters, digits
  and underscores, not starting with a digit) and a number at most 4 digits. A string, a
  template, an operator, a `$`, a nested call, a longer name or a longer number
  (`${X || "<token>"}`, `${fn("<token>")}`, `${a.b.<token>}`, `${make(12345678901234567890)}`)
  is outside it and is read as a value. Inside it, every name must also be a name: not
  spelled like a token (`${ghp_...}`) and not a run of 16 or more letters and digits that
  looks like a secret, and a short name with a digit and capitals (`accessToken2`) is a
  name. `$NAME` and a bare `${NAME}` are a reference only when NAME is
  a name: at most 40 characters, not beginning like a token (`ghp_`, `sk_`, `AKIA`, ...,
  unless it is a short snake_case name of letters such as `npm_config_cache`), and an
  environment variable's name (`GITHUB_TOKEN`, `npm_config_x`) or letters and underscores
  (`githubTokenForTests`). Anything else after a dollar sign (`$ghp_<token>`, a long
  random run) is a value.
  Whatever the first value is, a
  placeholder (`changeme`, `<token>`, an empty string) or a reference included,
  nothing after it is trusted by its shape: the whole rest of the line is split at
  quotes, operators and delimiters, and a run of 16 or more characters with a
  token prefix (`ghp_`, `sk-`, `AKIA`, `key-` with a digit in the part right after
  the hyphen, ...), or with letters and digits, that is not a placeholder, a path,
  a URL, a `NAME_LIKE_THIS` or a hyphenated name of lowercase words
  (`m3l-output-governor`) is a secret. A repository or package name is not one:
  every part of it starts with a letter and is a plain word or a short part of at
  most four characters that has a digit (`m3l`, `v2`, `s3`), at most two of those,
  and one is a plain word of three letters or more (a part of eight or more
  letters that are all hex digits, such as `deadbeef`, is not a word). So
  `key-value-store-v2` and `key-manager-v2-prod` are names. A token has a long
  part that mixes letters and digits (`key-a1b2c3d4...`), or groups of short ones
  (`ab12-cd34-ef56`), or a part that starts with a digit, as a UUID does.
  So a list element, a concatenation, a second argument or a JSON sibling after a
  value is read, and a line that holds a placeholder or a reference and a
  secret-looking run is refused. Not covered: a secret split across parts (`"ab" +
  "cd"`) or under 16 characters; one with no digit and no token prefix (letters
  only); a lowercase snake_case run, which is read as a name; a lowercase
  hyphenated run of plain words, or one with a short part that has a digit, which
  is read as a name; a token whose shape is only a prefix this list does not know;
  a name inside an interpolation that is a random run of fewer than 16 characters, or of
  letters only (a longer body is outside the grammar and read as a value); a short body
  outside the grammar, which a value of fewer than 16 characters passes whatever it is
  (a bare `${accessToken2}` is allowed only because the value is shorter than 16
  characters, not as a reference);
  and a secret written as a path or after a domain-like prefix. The other way, a real name with three or more short
  parts that carry a digit and 16 or more characters (`aws-s3-bucket-name-v2-eu1`),
  a part that starts with a digit (`key-rotation-job-2024`), and a long camelCase name
  that has a digit inside an interpolation (`${ctx.runner.accessToken2Value}`) are
  still blocked, by design: each is the shape of a token, and the edit that needs it
  names it another way.
  `ghp_`, `gho_`, `ghu_`, `ghs_` and `ghr_` tokens are blocked on their own.
  `tests/harness-guards-hardening.test.mjs` runs it over every tracked file of
  this repository and expects no hit, so the guard never refuses the edit that
  repairs a file the repository already holds.
- **Push guard and its helper are one unit.** `guard-git-push-signed.mjs` loads
  `signed-range.mjs` from `bin/lib/` or, where the root is a plugin and keeps no
  `bin/`, from `.claude/hooks/lib/` (the first copy that serves it wins). The sync reads
  only the first copy it finds, so keep one copy, not two. A guard beside a helper that is missing or older does not crash (under
  `onFailure: "block"` that would refuse every `Bash` call): it blocks a command
  that looks like a push, saying to refresh both files, and lets any other command
  through. The groundwork `--update` refreshes the pair together.

### Shell portability guard

`guard-shell-portability.mjs` blocks a Bash call that is certain to fail in the
shell Claude Code runs it in. A scan of 12,600 distinct Bash commands from past
sessions in the org's repositories found about 950 failed calls in 28 days, and
most were the same few mistakes written for bash or GNU tools. Each cost a turn.

The guard blocks only where the failure is certain, never where it is merely
possible, because a guard that blocks a command that works is worse than the
mistake it prevents. It reads the shell from `$SHELL`, the system from
`process.platform` and, for the `gh` rule, the call's `dangerouslyDisableSandbox`,
so a Linux or bash user never sees it fire. **One rule leans on policy**: the
`gh` rule assumes the sandbox is on, as the managed settings make it. The hook
cannot see that, so a Mac with the sandbox off is blocked on `gh … | head` even
though it would work there.

| Where | What it blocks | Why it always fails |
| ----- | -------------- | ------------------- |
| zsh | An unquoted `*` or `?` in a `--flag=value` word, such as `--include=*.ts` or `--format=%G?` | No file is named like that, so zsh stops with `no matches found` and runs nothing |
| zsh | An unquoted `?name=` in a word, such as `gh api repos/x/y?ref=z` | The same `no matches found` |
| zsh | A plain path glob that matches nothing in the working directory, such as `docs/*.md` | zsh stops before the command starts. Checked only in the first command of a line with no `cd`, `pushd`, `setopt`, `source` or `noglob`, because a later command may have created the files |
| zsh | A variable set to a quoted string with spaces, then used unquoted as a command, after `for x in`, or after `set --` | zsh does not split it: the command is not found, the loop runs once, or `$2` is empty |
| macOS | `sed -i SCRIPT` without a suffix argument | BSD `sed` reads the script as the backup suffix |
| macOS | `cat -A`, `head -n 0`, `head -n -N` | BSD `cat` has no `-A`, and BSD `head` rejects a count of 0 or less |
| macOS | `gh`, `git push`, `git fetch` or `git pull` in a call the sandbox exclusions do not cover whole: beside a command no exclusion names (a pipe, `&&`, `;`), or with a `cd`, a redirect other than `2>&1`, a `$(…)`, a subshell, an `if` or `for` block, a `git -C`, or a full path to the program. Unless the call sets `dangerouslyDisableSandbox` | The exclusions take a call out of the sandbox only when they cover every command in it, and those shapes keep it sandboxed even then ([settings reference](https://code.claude.com/docs/en/settings-reference), `sandbox.excludedCommands`). Sandboxed, Go's TLS check fails (`x509: OSStatus -26276`) and git cannot reach the remote with your credentials. A call made only of excluded commands, such as `gh a \| gh b` or `git add f && git commit -s -m x`, passes (tracker: M3L-167) |
| macOS | A script run by path, such as `bin/x.sh` or `node bin/x.mjs`, whose own text runs `gh` or `git push`, `fetch` or `pull`, unless the call sets `dangerouslyDisableSandbox` | The exclusions match the call's text, not what a script starts, so those calls run sandboxed and fail the same way. A heuristic: a script that calls `gh` only on a path it does not take is blocked too, and the retry outside the sandbox (which asks) is the way through, or under the strict managed sandbox the person running it with `!` in front. A script it cannot read, and a `gh` mentioned only in a comment line, pass |

One rule is left out on purpose: an unquoted word that starts with `=`
(`echo =====`). It failed in every session until 19 November 2026 and ran fine
after, so it depends on a zsh option the guard cannot see.

Replayed over the same commands, the guard flagged 362. Of those, 334 failed
with the matching shell error. The other 28 misbehaved without one: a `set --
$pr` loop leaves `$2` empty, and a `for r in $repos` loop runs once. A command
the parser cannot read is allowed. The entry is the one shown under
[Other guards](#other-guards), and `tests/harness-guard-shell-portability.test.mjs`
holds a case for each rule and for what must pass.

### Worktree guard

Implementation happens in a linked worktree off `origin/main`, never in a
shared checkout. `guard-shared-checkout.mjs` turns that rule into a hook: it
blocks an edit, a `git commit`, `git switch -c` and `git checkout -b` in a main
checkout, and allows `git pull` and `git worktree add`. It is stricter than
`guard-branch-isolation.mjs`, which only blocks `src/` and `tests/` writes while
a checkout is on `main`, so a repository keeps both. It reads the directory from
the hook input's `cwd`, because `CLAUDE_PROJECT_DIR` stays at the folder the
session started in even after it enters a worktree. A `git -C "$W"` or `cd "$W"`
is judged in the directory `W` names when the same command line set it to a
literal value once, outright, and the name appears nowhere else on the line except
as the operand of that `git -C` or `cd` (`W=../wt; git -C "$W" commit`). Outright
means not after `&&` or `||` anywhere before it (a newline after one continues it)
and not inside `if`, `case`, a loop or a brace group: one doubtful word (`read`,
`eval`, `source`, `if`, `then`, `done`, `{`, `!`, another `=`) drops every variable
of the line. A variable it cannot resolve is judged from `cwd`, and a `cd`
followed by `;` still counts both places, because the `cd` may have failed. A
command or subcommand that is a substitution (`git $(echo commit)`,
``git `echo commit` ``, `$(echo git) commit`) cannot be read and is judged as
writing, and so is a command word that is an expansion (`$G commit`), after a
prefix (`sudo`, `env X=1`, `time`, `xargs`, `if ...; then`) too. An expansion that
is only an argument (`cp $A $B`) is not. Not read: an expansion after
`sudo -u USER`, whose user name is taken for the command. It also covers `NotebookEdit` (the file is the
notebook's `notebook_path`). It fails open on a payload it cannot read, because
failing closed would refuse every `Bash` call if Claude Code changed its input;
`onFailure: "block"` covers a crash or a timeout.

The file is a starter: a new repository gets it from `bootstrap.json`, and the
template sync refreshes a copy that is an older version of it (`sync.json`,
`starters`). Copying the file does nothing until `.claude/settings.json` runs
it. A new repository gets both entries from `files/claude-settings.json`; for an existing one, add the two entries, the `Bash` one inside the existing `Bash` matcher and
the other inside `Write|Edit|NotebookEdit`:

```json
{
  "type": "command",
  "if": "Bash(git *)",
  "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/guard-shared-checkout.mjs\"",
  "timeout": 30,
  "onFailure": "block"
}
```

```json
{
  "type": "command",
  "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/guard-shared-checkout.mjs\"",
  "timeout": 30,
  "onFailure": "block"
}
```

`tests/harness-starter.test.mjs` keeps the starter identical to this
repository's own hook, which is the one that runs here.

## Working conventions

Rules that no linter in the standard enforces, written down because the same
fix kept landing by hand in several repositories. A test or a baseline item
backs each one where the rule can be checked.

### Shell scripts

Call `mktemp` with a template under `$TMPDIR`: `mktemp -d "${TMPDIR:-/tmp}/NAME.XXXXXX"`.
On macOS a bare `mktemp` ignores `$TMPDIR` and writes under `/var/folders`, which the Claude
Code sandbox refuses, so the script fails with "Operation not permitted" there. The form
above behaves the same on macOS, Linux and in CI. `tests/shell-mktemp-template.test.mjs`
fails on a bare call.

A script that runs under `set -e` and `trap 'exit 3' ERR` must not read a
list from process substitution when a failed call would then read as "nothing
to do". In `while read ... done < <(gh ...)` the status of the substitution is
lost, so a failed `gh` call ends the loop with no items and the script reports
a clean run. Read the list into a variable first, which does reach the trap:

```bash
repos="$(gh repo list "$OWNER" --json name --jq '.[].name')"
while IFS= read -r name; do ...; done <<<"$repos"
```

Where the empty list is the right answer when the call fails, say so with
`|| true` inside the substitution and a comment. ShellCheck knows the sibling
problem as SC2155 (`local x=$(cmd)` hides the status of `cmd`), which it
reports by default. Its optional check for masked returns (SC2312) is not
enabled: it reports 60 places in these scripts and their tests, nearly all
fine, which would bury the real ones. `tests/shell-process-substitution.test.mjs` is a ratchet
instead: it counts the unguarded `< <(` sites per script and fails when a
script gains one. Convert a site to the variable form and lower its number in
the test.

### Bash commands that Claude Code runs

On macOS the shell is usually zsh, and zsh does not split an unquoted
`$variable` into words the way bash does (zsh FAQ, 3.1). `for x in $list` runs
once with the whole string, and `gh pr view $number` gets an empty argument when
the variable is unset. Use an array (`"${items[@]}"`), `${=var}` for one
deliberate split, or write each argument out. This showed up in at least eight
commands across five repositories before it was written down.

Past sessions in the seven repositories logged about 950 failed Bash results
between 26 October and 23 November 2026. These mistakes recurred the most, so
write the right form the first time:

| Mistake | What happens | Write instead |
| ------- | ------------ | ------------- |
| Unquoted glob: `--include=*.ts`, `ls dir/FILE*`, `--format=%G?` | zsh stops with `no matches found` before the command starts | Quote it: `--include='*.ts'` |
| `?` in a URL: `gh api repos/x/y?ref=z` | The same `no matches found` | Quote the whole URL |
| `C="node cli.js"; $C pack` | zsh looks for a program named `node cli.js` | An array, `${=C}` or a function |
| `echo == text` | In default zsh, `==` is read as a command lookup and stops with `= not found`. It ran fine after 19 November 2026, so it depends on a zsh option | Quote it: `echo '== text'` |
| `sed -i 's/a/b/' file` | BSD `sed` reads `s/a/b/` as the backup suffix | Use the `Edit` tool, or `sed -i ''` |
| `cat -A`, `head -c 0`, `head -n -3` | BSD tools lack these | `od -c`, or `awk` |
| `pnpm -s`, `pnpm -s knip` | pnpm 12 rejects `-s` | `pnpm --silent` or `pnpm run` |
| `sleep 90; gh pr checks N` | Claude Code blocks a foreground `sleep` | `gh pr checks N --watch`, or `Monitor` with an until-loop |
| `gh api … \| head`, `gh … && …`, `n=$(gh …)`, `gh api … > f` | `gh *` is excluded from the sandbox only when the exclusions cover every command of the call and it has no `cd`, redirect, substitution or subshell, so such a call stays sandboxed and `gh` fails TLS on macOS (`x509: OSStatus -26276`). `guard-shell-portability` blocks it | One `gh` per Bash call, filtered with `--jq` or `--template` |
| `cd repo && git push`, `npm test && git push`, `git push > log` | The same rule for `git push`, `fetch` and `pull`: sandboxed, they cannot reach the remote with your credentials. `guard-shell-portability` blocks it on macOS | Each as its own Bash call, from inside the repository |
| `bin/x.sh`, `node bin/x.mjs` where the script runs `gh` or `git push` | The exclusions match the call's text, not what the script starts, so its `gh` and `git push` run sandboxed. `guard-shell-portability` blocks it on macOS | Retry with `dangerouslyDisableSandbox`, which asks. Under the strict managed sandbox the retry is ignored: the person runs it with `!` in front |

A session in a worktree also refuses a command it cannot prove stays inside the
worktree. A `for` loop, a `cd DIR;` before `git`, a heredoc next to `git`, or a
scratch path that contains `.github` all trip it, and about 190 refusals in
`.github` and `m3l-groundwork` came from that. Keep each call short and
single-purpose, and pass the repository with `git -C` or `gh --repo` instead of
`cd`.

### Working with Claude Code

Two habits the maintainers stated again and again, in at least four
repositories, and that were only in memory files. They are org policy, not
Anthropic guidance, and no check enforces them.

- **Create and edit skills through `/skill-creator`.** Do not hand-write a
  `SKILL.md`: the skill-creator plugin interviews, drafts and tests it. Its use
  is optional in Anthropic's documentation; here it is the rule.
- **Verify a fact against the official source before acting on it.** For
  Claude Code, the Claude API, GitHub, a tool or a standard, read the vendor's
  current page and cite it in the pull request, or say that none exists. Do not
  rely on recalled behaviour, and say "unverified" where a page did not load.

A brief, the body of a new skill or agent, and an SDK or headless prompt follow
the [Claude Code prompt reference](claude-code-prompt-reference.md). It is
optional for a prompt typed in a session.

### Files that a tool writes

A file written by the template sync, the design re-sync, release-please or
pnpm is not formatted by the repository's formatter, so a formatter that
checks it fails every pull request that tool opens. List such files where the
formatter looks, once per repository:

| Formatter | How | Official page |
| --------- | --- | ------------- |
| Prettier | `.prettierignore` (gitignore syntax) for `design/` and the synced starters. An `overrides` entry with `files` and `"options": { "parser": "json-stringify" }` for the JSON that release-please rewrites, such as `.claude-plugin/plugin.json` and `.release-please-manifest.json`. The parser's whitespace resembles `JSON.stringify()`, which is what release-please writes; that match is observed in two repositories, not documented | prettier.io/docs/ignore, prettier.io/docs/configuration, prettier.io/docs/options |
| Biome | A negated pattern in `files.includes` (`!design/**`). `!!` also leaves the path out of project analysis | biomejs.dev/guides/configure-biome |
| ESLint | `globalIgnores([".claude/hooks/guard-*.mjs", "bin/lib/signed-range.mjs"])` (or `".claude/hooks/lib/signed-range.mjs"` where the helper lives there) in `eslint.config.js`, the helper from `eslint/config` that the ESLint page names for ignoring files and directories. Patterns are relative to the config file | eslint.org/docs/latest/use/configure/ignore |
| editorconfig-checker | `Exclude` in `.editorconfig-checker.json`, a regular expression per entry | github.com/editorconfig-checker/editorconfig-checker |

The files to list are the vendored `design/` copy, the JSON and YAML a release or
`pnpm` rewrites, and every starter the sync refreshes, at the paths `sync.json`
gives:

| Starter | Path |
| --- | --- |
| The worktree guard, the secret guard, the double-background guard, the shell portability guard, the push guard | `.claude/hooks/guard-shared-checkout.mjs`, `.claude/hooks/guard-secret-writes.mjs`, `.claude/hooks/guard-double-background.mjs`, `.claude/hooks/guard-shell-portability.mjs`, `.claude/hooks/guard-git-push-signed.mjs` |
| The push guard's helper | `bin/lib/signed-range.mjs`, or `.claude/hooks/lib/signed-range.mjs` where the root is a plugin and keeps no `bin/` |
| The sign-off guard | `.claude/hooks/require-signoff.sh` |
| The config files | `.gitattributes`, `.editorconfig`, `.betterleaks.toml`, `CODEOWNERS` (`.github/`, the root or `docs/`) |

A repository without a formatter has nothing to do. Two reasons to list them:

- **Formatting a verbatim copy turns it into a custom copy.** The sync then never
  reports or refreshes it again, and the repository keeps an old guard without
  anyone noticing.
- **A refresh the formatter rejects fails the repository's `Format check`.** The
  starters are written to the org's style, which a repository's Prettier or
  Biome configuration may disagree with, and a refresh pull request cannot pass
  its own required check. The first guard refresh failed this way in
  `m3l-claude-mentor`, and a dry run showed `m3l-groundwork` would.

**A repository's own tests of a starter follow the starter's version.** A test
that pins what a guard did last month fails when the sync refreshes it, which is
what a refresh pull request is for. The change from fail-open to fail-closed
guards broke three tests in `m3l-claude-mentor` and a fake `git` in
`m3l-plugins`, each pinning the old behaviour. When a refresh fails a test, change
the test to the new behaviour, and never the starter: an edited copy is custom.
The starters' own tests are in this repository (`tests/harness-*.test.mjs`) and
cover the contract, so a repository that only wants the guard to run needs none
of its own.

### Lines two pull requests both edit

A list that every change touches is a merge conflict waiting to happen: the one line that names every script in `verify.yml` was edited by most pull requests that added a script (`.github` had six reported conflicts, most there). Two rules remove the common cases.

- **Check scripts by glob, not by name.** `bash -n` reads one script and takes the rest as arguments, so a list on one line checked only the first. Loop over `bin/**/*.sh` with `shopt -s globstar nullglob` and pass the same array to `shellcheck`. Fail when a glob matches nothing, so a moved folder cannot turn the check into a pass. `.github/workflows/verify.yml` is the example.
- **A file that only grows at its end can merge by union.** In `.gitattributes`, `docs/log.md merge=union` keeps both sides' added lines instead of conflicting. Git does not order them, so use it only where a check or a reader copes with that (`knowledge/log.md` here, whose entries `bin/knowledge-parity.mjs` checks for date order). The `gitattributes` starter carries the line as a comment, because a path other repositories lack would be noise.

The `main` ruleset now merges through a merge queue, which removes the remaining catch-up merges: every workflow that runs a required check listens to `merge_group` (see [Dependabot auto-merge](#dependabot-auto-merge)).

## Claude Code managed settings

`claude/managed-settings.json` is the organization policy for Claude Code. An
Owner pastes it into **Organization settings > Claude Code > Managed settings**
in the claude.ai admin console, and every member receives it. It is additive:
it adds rules on top of each repository's own `.claude/settings.json` and
hooks, and never replaces them. This file is the reviewed source, so change it
here by pull request and paste the result, never edit the console alone.

> [!WARNING]
> Never set `allowManagedHooksOnly` or `allowManagedPermissionRulesOnly`. Each
> one silently turns off the guard hooks and permission rules in every
> repository, and nothing in a repository can detect it.

| Setting | Value | Why |
| ------- | ----- | --- |
| `forceLoginMethod`, `forceLoginOrgUUID` | `claudeai`, the Monte3L organization | Only members of this organization can use Claude Code. A wrong UUID locks everyone out |
| `requiredMinimumVersion` | `2.1.354` | The first version that understands `deniedModels` was 2.1.283. 2.1.285 adds the sandbox rules a repository cannot override (`allowUnsandboxedCommands`, admin-required mode). 2.1.295 adds `onFailure` for hooks, and 2.1.315 lets a managed hook of a Team login run without the approval dialog. 2.1.345 adds `sandbox.allowManagedExcludedCommandsOnly`, and 2.1.354 adds the Claude 5.6 models ([changelog](https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md)). Older clients would ignore the rules or ask every member to approve the hook. A client below the minimum exits at startup, so update each machine before raising it (`claude update` still works below the minimum) |
| `forceRemoteSettingsRefresh` | `true` | Closes the fetch-failure hole. By default a client whose settings fetch fails starts on cached settings for up to 24 hours, and after that a session that does start runs with no policy at all: no sandbox, no hook, no deny rules. With `true` Claude Code blocks at startup until it has fetched the settings freshly, and exits if the fetch fails, even when a cached copy exists (`claude auth` subcommands still run). **The price is availability**: while the settings endpoint is unreachable nobody can start Claude Code, and an offline laptop cannot start a session. A running session is not affected, because the hourly refresh stays fail-open. Anthropic's docs say a `true` from any admin-controlled managed source is honored, so the console file can carry it. **Two limits remain.** A value delivered by the console is read from the cached settings, so it does not apply on the first launch of a machine, before any payload has arrived. To cover that and to stop depending on the cache, an endpoint-managed file holding only `{"forceRemoteSettingsRefresh": true}` must sit in the system directory (`/Library/Application Support/ClaudeCode/managed-settings.json` on macOS, `/etc/claude-code/managed-settings.json` on Linux): it coexists with the console policy, because this key is read from every admin source, but it needs MDM or administrator rights, which a machine without them does not give. Anthropic's docs also call server-managed settings a client-side control, not a security boundary: on an unmanaged device a user needs no administrator rights to bypass them. The docs state no minimum version for the key, and a client that does not know it ignores it. Check a machine with `claude doctor` (the `Managed settings (remote)` line says whether the fetch worked and whether a cached policy applies) |
| `syncClaudeAiSkills`, `syncClaudeAiPlugins` | `false` | Skills and plugins enabled on a personal claude.ai account no longer load. Existing synced items move to `.trash/` |
| `disableClaudeAiConnectors` | `true` | claude.ai connectors are not fetched in the terminal, IDE extensions or Agent SDK. Cloud sessions and the desktop app are not covered |
| `availableModels`, `deniedModels` | Family aliases, minus Haiku 4.5 and Opus 4.7 | A family alias covers the whole family, so legacy models need an explicit deny. `model` stays a per-user choice |
| `attribution.sessionUrl` | `false` | No claude.ai session link in commits made from cloud or Remote Control sessions. The trailer and PR text are unchanged |
| `strictKnownMarketplaces`, `extraKnownMarketplaces` | `anthropics/claude-plugins-official`, `monte3l/m3l-plugins`, `skills-dir` | One identity per marketplace. `skills-dir` keeps plugins under `~/.claude/skills/` loading |
| `autoMode.environment` | `$defaults` plus the monte3l context | The classifier treats `github.com/monte3l`, `*.monte3l.com` and the publish environments as known. npm publishing is the only deploy target, because the docs sites are [retired](#retired-docs-sites). `docs-cloudflare` stays among the protected environments until an owner deletes the ones that are left. Without `$defaults` the built-in rules are lost |
| `sandbox.enabled`, `sandbox.failIfUnavailable` | `true`, `true` | Bash and its child processes run in an OS sandbox (Seatbelt on macOS, bubblewrap on Linux and WSL2). A managed boolean overrides every lower scope. `failIfUnavailable` makes Claude Code exit at startup instead of running unsandboxed, which is what a silent fallback would do |
| `sandbox.autoAllowBashIfSandboxed` | `false` | Sandboxed Bash still goes through the permission rules. Set explicitly, because the default changed in 2.1.324 |
| `sandbox.allowUnsandboxedCommands` | `false` (tracker: M3L-65) | The strict stage. Claude Code ignores Claude's requests to run a command outside the sandbox, so a command that fails sandboxed stays failed, whatever the permission mode ([sandbox admin config](https://code.claude.com/docs/en/sandbox-admin-config)). Before this, a retry went to whoever approves in that mode, and in auto mode that was the classifier: the macOS trial saw `git config` and `git remote add` retried with no question. Two things follow. A repository's own `excludedCommands`, `ignoreViolations`, `allowedDomains`, `allowUnixSockets` and `allowMachLookup` entries stop applying (in `.claude/settings.json` and `.claude/settings.local.json`; its deny entries still apply), so every exclusion the trials found is in this file: the git write and network commands, `git worktree add`, `remove` and `prune`, `gh`, `docker`, `podman` and `limactl`. No org repository had entries of its own when this was set. And what used to need a retry now needs a person: `git config`, and the scripts that call `gh` on macOS (`apply-repo-baseline.sh`, `org-audit.sh`, `new-repo.sh`) are run by the person with `!` in front, which Anthropic's docs keep outside the sandbox ([sandbox setup](https://code.claude.com/docs/en/sandbox-setup)). Commands in `excludedCommands` still run outside the sandbox, so this does not change the two residual risks in that row |
| `sandbox.allowManagedExcludedCommandsOnly` | `true` | Only the exclusions in this file count. `allowUnsandboxedCommands: false` already drops the ones a repository adds, but not the ones a developer adds in `~/.claude/settings.json` or with `--settings` ([sandbox admin config](https://code.claude.com/docs/en/sandbox-admin-config)), and an excluded command can run without the sandbox's file, host and credential limits. Added in 2.1.345. On 2026-12-29 the [changelog](https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md) described it ("only admins can exclude commands from the sandbox") and the settings reference did not list it yet. A tool that needs an exclusion gets it here, by pull request |
| `sandbox.network.strictAllowlist` | Not set (off) (tracker: M3L-420) | When on, a host outside the allowlist is refused with no prompt in every mode, and Claude Code [ignores the hosts Claude names for one command](https://code.claude.com/docs/en/settings-reference#sandbox-network-strictallowlist) in auto mode. **It stays off**, decided on 2026-12-30 after a review of the strict sandbox's first weeks. In auto mode a host that Claude does not name is already refused, and a named one is reviewed with the command and opens for that command only. With the setting on, each such host would need a standing entry that is open to every sandboxed command, which is wider. Some cannot be listed safely: GitHub serves job logs and artifacts from numbered Azure storage hosts, and the only wildcard that covers them, `*.blob.core.windows.net`, covers anyone's storage account. In manual and acceptEdits mode the prompt is still how a missing host is found. The effect on auto mode is read from the docs and was not tried. It is a user or managed key, so a member can still turn it on for themselves |
| `sandbox.excludedCommands` | `git push *`, `git fetch *`, `git pull *`, `gh *`, `docker *`, `podman *`, `limactl *`, and the git commands that write `.git`: `git commit *`, `add`, `checkout`, `switch`, `merge`, `rebase`, `reset`, `restore`, `stash`, `branch`, `tag`, `rm`, `mv`, `cherry-pick`, `revert`, and `git worktree add *`, `git worktree remove *` and `git worktree prune` | Two reasons. The documented incompatibilities: git over SSH, Docker, and `gh` TLS on macOS (Go's certificate check needs the system trust service `com.apple.trustd.agent`, which Seatbelt blocks, so it fails with `OSStatus -26276`). Anthropic's [sandboxing](https://code.claude.com/docs/en/sandboxing) page names the exclusion as the fix. Rootless Podman is on the same list ([troubleshooting](https://code.claude.com/docs/en/sandbox-troubleshooting)): on Linux it stops at `mkdir /run/user/UID/libpod: read-only file system` (seen 2026-12-31, tracker: M3L-266). `limactl` is there because Podman on a Mac can run in a Lima machine, whose sockets and disks are in `~/.lima` ([Lima internals](https://lima-vm.io/docs/dev/internals/)), a folder the sandbox does not let a command write. That one follows from the documentation and was not reproduced. **What these two weaken:** like `docker`, they can mount any folder of the user into a container or a machine and run any program there, so `denyRead`, `denyWrite` and the host list do not hold for them. No rule allows them, so the permission mode still judges each call. `sandbox.enableWeakerNetworkIsolation` is not used: the docs scope it to a MITM proxy with a custom CA (`network.httpProxyPort`), which we do not run, and say it opens a possible data exfiltration path through the trust service. The proxy is not the cause (`curl` and `git` pass through it). And an upstream bug (anthropics/claude-code#97839): on macOS a sandboxed `git add` or `git commit` fails with `Unable to create '.git/index.lock': Operation not permitted` in an ordinary repository, and `allowWrite` for `.git` does not help. The trial of 2026-12-02 (M3L-64, M3L-65) showed that an excluded `git add` and a signed `git commit -S` work, so the exclusion is the fix that does not roll the sandbox back. `git worktree remove` and `prune` are excluded for the same reason (M3L-166): the sandbox leaves the repository's `.git/worktrees` read-only apart from the session's own worktree, so a sandboxed `git worktree remove` of any other one deletes its files and then fails on that directory, leaving it half removed. Remove only acts on a registered worktree whose own `.git` file points back at the repository, so it cannot be aimed at an arbitrary folder, and it refuses one with changes unless `--force` is given. `git worktree add` is excluded since M3L-266, which reverses the M3L-166 decision to keep it sandboxed: it stops at `could not create directory of '.git/worktrees/NAME'`, and `EnterWorktree` does not replace it for a worktree at a chosen path. **What it weakens:** it writes a checkout wherever its path points, outside the session's folders too, and it runs the repository's `post-checkout` hook unsandboxed, as the excluded `git checkout` already does. No rule allows it, so the permission mode still judges the path, and `guard-git-options.mjs` checks its options like those of the other excluded git commands. `move`, `lock`, `unlock` and `repair` stay sandboxed, because nothing needs them. `git config` is never excluded: an unsandboxed one would write `.git/config` past `denyWrite`. These run outside the sandbox, so every rule for them stays in the permission rules (`git reset --hard*` still asks). An exclusion applies only when every command in the call matches it: `git add f && git commit -m x` stays sandboxed and fails, so run each excluded command as its own call. A `cd` anywhere in the call, or a global `git -C <dir>` before the subcommand, also keeps it sandboxed, so `git -C repo worktree remove x` fails like a sandboxed remove. No `git -C *` entry is added: a wildcard before the subcommand would also match other global options (`-c`, `--git-dir`), and the sandboxing page says a `git -C` call stays sandboxed anyway. Run the plain form from inside the repository, after a `cd` in its own call (M3L-173). They run hooks and the signing program outside the sandbox, so they join push, fetch and pull in the residual risk below |
| `sandbox.filesystem.allowWrite` | Four pnpm lock folders, on Linux (`/run/user/1001/NAME-1001`) and on macOS (`/private/tmp/NAME-501`): `pnpm-store-operation-locks`, `pnpm-dir-locks`, `pnpm-modules-swaps`, `pnpm-verify-deps-install-locks` (tracker: M3L-266) | pnpm 12 keeps its locks in `XDG_RUNTIME_DIR`, or in `/tmp` when that is not set ([pnpm: storeDir](https://pnpm.io/settings/store)), and the sandbox lets a command write to neither. Without the first folder every install stops with `ERR_PNPM_STORE_DIR_OPEN_OPERATION_LOCK`. Without the others pnpm goes on without the lock, so two installs in one project can undo each other's work: it warns for `verify-deps` and says nothing for the other two. **What it weakens:** a sandboxed command can hold or delete a lock and so stall or unserialize another install. The folders hold no package and no secret. The user ID is written out because on Linux only a trailing `/**` works in this list and no variable is documented ([settings reference](https://code.claude.com/docs/en/settings-reference)): 1001 is the Linux account this was tested on and 501 the first account on a Mac, and an account with another ID needs its own entries. On Linux an entry for a folder that does not exist has no effect, so each machine creates the four at login with a user `tmpfiles.d` file (`d %t/NAME-1001 0700`). The macOS entries follow from pnpm's documentation and were not reproduced. **The package store is not listed.** pnpm does not fail without it: when it cannot hard link from the shared store it uses one inside the project or beside it, and on Linux it does so even when the shared store is writable, because the sandbox mounts each allowed folder separately. A writable shared store would also let one sandboxed command change a package that every other project then installs. The cost is a second download, and `pnpm add` in a `node_modules` that was installed outside the sandbox stops with `ERR_PNPM_UNEXPECTED_STORE` until `pnpm install --force` rebuilds it |
| `sandbox.filesystem.denyRead` | The `Read` deny paths, in sandbox syntax | A `Read` deny does not stop `bash -c 'cat ~/.ssh/id_ed25519'` or `grep -r`. This list does, at the OS level. Sandbox paths use `~/` and `/` prefixes, so `**/.env` becomes `~/**/.env`. `tests/managed-settings.test.mjs` keeps the two lists in step. The `~/**` form covers only paths under the home directory: a project kept elsewhere (`/srv`, `/Volumes`) is not covered, and a root-anchored `/**/.env` is documented as matching nothing on Linux, so add explicit roots if a machine keeps projects outside home |
| `sandbox.filesystem.denyWrite` | `.git/config`, `config.worktree` (top level and per worktree), `.git/commondir`, the same three files under `.git/modules/**` (nested submodules), `.git/hooks/**` and `~/.config/git/**` | `git fetch`, `pull` and `push` run outside the sandbox, and a `core.sshCommand` or `core.hooksPath` planted in a git config by a sandboxed command would run there. `commondir` is listed because rewriting it points git at a config the writer controls. `.git/info/**` is not listed: it holds ignore and attribute files, and an attribute filter needs a config entry that is already protected. The sandbox already protects `.gitconfig` and `.git/hooks`, and the hooks entry makes that explicit. Like `denyRead`, the `~/**` entries cover only paths under the home directory. On Linux and WSL2 the docs accept only a trailing `/**` in this list, so the wildcard entries have effect on macOS only, and the trial must confirm the platform behavior. `git config` and `git remote add` fail in the sandbox as a result (the macOS trial confirmed it, so the entry works there), and under `allowUnsandboxedCommands: false` Claude cannot retry them outside it: a person runs one with `!` in front when it is really needed |
| `permissions.ask` for `Bash(dangerouslyDisableSandbox:true)` | Part of the ask list below | Every retry outside the sandbox needs a person. Without it, auto mode lets its classifier approve the retry and a failed sandboxed command escapes with no prompt. The trial of 2026-12-02 confirmed the rule fires in auto mode (the retry asked), and that the same rule under `deny` refuses it. Under `allowUnsandboxedCommands: false` the retry is ignored before it reaches the rule, so the rule is a backstop: it keeps asking if the strict stage is ever switched off. Keep it under `ask`, not `deny`, for that case |
| `hooks.PreToolUse` (`Bash`, `onFailure: block`) | The hook in `claude/hooks/guard-git-options.mjs`, embedded by `bin/managed-hook.mjs` | An excluded `git fetch` is also auto-allowed (`Bash(git fetch*)`), so a flag that names a program for git to run would execute it outside the sandbox with no prompt: `--upload-pack` (`fetch`, `pull`), `--receive-pack` and `--exec` (`push`), `rebase --exec` (`-x`, also in a cluster such as `-qxevil`) and a `--strategy` that is not a built-in one. Permission rules match command text, and every review found another spelling that a glob missed: an abbreviation (`--ex`, git takes any unambiguous prefix), a cluster, a quoted or escaped flag, `$'-x'`, a variable. The hook splits the command into words the way a shell does, removes the quoting, strips `VAR=x` and wrappers (`env`, `command`, `nice`, `timeout`, `nohup`, `time`), looks into `bash -c`, `eval`, `$(...)` and every command of a compound line, and judges the arguments of each excluded git command. It also refuses global `-c`, `--config-env`, `--exec-path` and `--git-dir` before an excluded subcommand, `-C DIR`, `env -C DIR` and a `cd`, `pushd` or `popd` in the same call into a directory that does not exist, lies outside the home directory or is built from an expansion, because `denyWrite` protects `.git/config` only under home, so a repository that a sandboxed command made in `/tmp` could carry a `core.fsmonitor` that runs unsandboxed (a path is resolved through symlinks; once the call changes directory only an absolute path is accepted, because a relative one depends on the earlier `cd`, and `CDPATH` is refused like the other variables), a variable that changes what git is or starts (`PATH`, `LD_*`, `DYLD_*`, `GIT_DIR`, `GIT_CONFIG*`, `GIT_SSH_COMMAND`, `GIT_PROXY_COMMAND`, `GIT_ASKPASS`, `GIT_PAGER`, `PAGER`, and the others in the source) or an editor (`GIT_EDITOR`, `GIT_SEQUENCE_EDITOR`, `EDITOR`, `VISUAL`) other than `true`, `:` or `false`, wherever the call sets it: a prefix, `env`, `export`, an earlier command, and also when an expansion makes part of the value (`GIT_EDITOR=true git rebase --continue` still works), and an argument built from an expansion that could be an option (`git rebase $FLAG`; the value of an option that takes one for that subcommand is fine (`git merge -m "$msg"`, `git rebase --onto "$base"`), but not for another one (`git rebase -m $X` is denied, because rebase's `-m` takes no value), and `git commit -m "$(cat ...)"` is fine because `commit` has no dangerous option). The built-in strategies (`ort`, `recursive`, `resolve`, `octopus`, `ours`, `subtree`) stay allowed, so `git merge -s ours` works: a name that is not one makes git run `git-merge-NAME` from the path. It also refuses a `git commit` or `git push` chained with another command in one call (`&&`, `||`, `;`, `|`, `&` or a new line, tracker: M3L-268): the exclusions `git commit *` and `git push *` match the whole call, so the chained form runs sandboxed and fails, and the reason tells the session to run it as a call of its own. A message built in `$(...)` or a here-document is part of the git command and does not count. **It fails closed**, unlike the repository guards: a command it cannot read that mentions git is denied, and `onFailure: block` makes a hook that cannot start (no `node`) block every Bash call, because a missing script otherwise fails open. The hook is inline (a base64 data URL in `node --input-type=module -e`), because managed settings are JSON and cannot deliver a file, and a plugin would put the policy and the hook in two repositories that can fall out of step. Edit the source and run `node bin/managed-hook.mjs --write`; `--check` is part of `bin/check.mjs`, so an edit that is not embedded cannot merge. **Size:** the source is about 39 KB and the command about 52 KB. Anthropic documents no limit on a hook command or on the settings document, but Linux caps one argument at 128 KiB and the whole command reaches `sh -c` as one, so `tests/managed-hook.test.mjs` fails above 80 KB of source (a command of about 107 KB). It grew through seven fixes in one day, so a hook that nears the cap is a reason to ship it as a plugin force-enabled through `enabledPlugins` instead (documented: users cannot disable it, it runs in subagents, and the marketplace `ref` and plugin `version` can be pinned). `allowManagedHooksOnly` stays unset, so the repository hooks still run beside it. `requiredMinimumVersion` must stay at `2.1.315` or later: from that version a managed hook of a Team login skips the approval dialog. The todo of a rebase, cherry-pick or revert can hold an `exec` line that a later excluded `git rebase --continue` runs outside the sandbox, so `denyWrite` lists `rebase-merge`, `rebase-apply` and `sequencer` in the main git directory, in a linked worktree's (`.git/worktrees/NAME/`) and in a submodule's (`.git/modules/`), each as the directory itself (so a symlink cannot replace it) and its contents: nothing sandboxed needs to write there. The hook only looks at the commands in `excludedCommands` and at the options above: `git diff --exit-code`, `git commit --edit` and `git grep --extended-regexp` are not affected, and `--rec` stays allowed, because it is ambiguous with `--recurse-submodules` and git refuses it. What the hook cannot see is an editor variable set outside the call (a shell profile), a program that git finds through a config that something else wrote, and a bare repository under home that `-C` points at: its config is not at `.git/config`, so `denyWrite` does not cover it. `--work-tree` is not refused, because it does not change which config git reads. Narrowing the exclusions to argument-free commands is not workable, because `git fetch origin` and `git push origin BRANCH` take too many forms. **Residual risk:** the sandbox cannot protect the `.git` gitfile that a linked worktree uses, because denying writes to `.git` would break every sandboxed commit. A sandboxed command that rewrites it can point an excluded git command at a config it controls. **Second residual risk:** a command outside the sandbox is not bound by `denyRead`, so it can read any file the user can read. `git commit -F FILE` puts the file into a commit, `gh gist create FILE` uploads it, and `git push` or `gh` can send it out. No deny rule closes this: a rule on `-F` misses `-sF` (our commits use `-s`), and a rule loose enough to catch that blocks ordinary commit messages. The macOS trial (M3L-64) found that dropping the git exclusions is not possible today: SSH needs `~/.ssh`, `gh` fails TLS inside the sandbox on macOS, and sandboxed `git add` and `git commit` fail on `index.lock` (the earlier reading, that gpg failed, was wrong: the commit never reached gpg). The git exclusions stay until the upstream fix. The strict stage (`allowUnsandboxedCommands: false`, M3L-65) closes the retry path but leaves both risks as they are, because they live in the excluded commands, which it does not change: they stay accepted, and each still needs its own answer |
| `hooks.PreToolUse` (`Bash\|Write\|Edit\|NotebookEdit` and the two folder-access device tools, fails open) | The hook in `claude/hooks/guard-repo-scope.mjs`, embedded by `bin/managed-hook.mjs` with the shell parser of `guard-git-options.mjs` (tracker: M3LI-13) | Work happens inside a repository, never in the folder that holds the clones. A session started in `~/workspaces/monte3l` (or `/workspace` in a cloud thread) loads that folder's harness and none of a repository's guards, and its sandbox may write to every repository below it. The hook refuses only what it can judge from the call: a `Write`, `Edit` or `NotebookEdit` whose target lies under a workspace root (`~/workspaces/monte3l`, `/workspace`, `/root`) and not inside a work tree whose origin is a monte3l repository; a git write (the `excludedCommands` subcommands) or a file redirection there, judged from the directory after an in-call `cd`, `pushd`, `git -C` or `env -C`, falling back to the hook input's `cwd`; a git write in a `device_bash` command, and a shell write in one (a redirection, `tee`, `sed -i`, `rm`, `mv`, `cp` and the like, tracker: M3L-265) to a path under `~/workspaces/monte3l` or under the folder-access mount of an org repository folder (`$HOME/mnt/F`, `~/mnt/F` or `/sessions/ID/mnt/F`, also after a `cd` into one, where F is `.github`, or F or a folder at any depth below it is named `monte3l` or `m3l-*`; the session's `outputs` folder, `/tmp` and any other connected folder stay writable, and a mount written with the device's literal home folder is not seen); and a `device_commit_files` path under either. One thread works in one repository (tracker: M3L-335): when the session started inside a repository under a root (`CLAUDE_PROJECT_DIR`, which the hooks reference says stays at the folder the session started in, also after a `cd` or a worktree), a write or git write in any other repository is refused as well. The same git directory (a linked worktree) or the same `owner/name` origin (another clone, over https, ssh or the cloud proxy) counts as its own (a submodule keeps its own config, so it counts only when its origin is the same), an unreadable `.git` where the session started drops only this rule, and reads are never judged, so a `.github` session still reads its siblings but no longer edits them: `bin/wt.sh` still creates a sibling worktree, because the hook does not see the git calls inside a script, but the edits there are refused, so that work runs in a thread started in the sibling repository. A session that started in no repository (a cloud thread in `/workspace`, the folder that holds the clones, the scratchpad) keeps the rule above, and the device tools are judged as before. Everything else passes, including clone setup (`mkdir -p` and `git clone`, neither a git write) and the allow-list: `/mnt/project-files`, `/tmp` and `$TMPDIR`, `~/.claude`, and the package caches. A repository is found without running git, because hooks run with full access: walk up to `.git`, follow a `.git` file through `gitdir:` and `commondir`, read the origin from the config as text, and accept `github.com/monte3l/` and the cloud git proxy's `/git/monte3l/`. A work tree with no origin yet passes. **It fails open**, unlike `guard-git-options.mjs`: an internal error, an unreadable payload or `.git` lets the call through, and the entry has no `onFailure`, because a fail-closed bug would block every write in every session for up to an hour after a revert. **Untested:** the device tools run in the cloud container, so the hook judges their text only, and whether a managed matcher reaches an MCP tool in a project thread has not been tried. **Size:** both sources together are about 67 KB, under the same 80 KB source cap, and the command about 89 KB |
| `sandbox.network.allowLocalBinding` | `true` | On macOS the sandbox refuses `listen()` on a port (`EPERM`) and a connection to a localhost port. Test suites start a stub HTTP server on `127.0.0.1` (`tests/bestpractices-*.test.mjs`) and wait for it, so with the default `false` the whole suite hung instead of failing. The setting has no effect on Linux and WSL2, where each sandboxed command has its own loopback interface. **It widens the sandbox**: Anthropic's sandboxing page lists it among the keys to set `false` when it is not needed, because a sandboxed command can then reach any unauthenticated service on the machine's loopback, and a listener on a non-loopback address accepts connections from other machines. Stubs and dev servers must bind `127.0.0.1`. Dropping the setting means running the suite unsandboxed, which is a worse trade: a retry outside the sandbox sees `~/.ssh` and every other `denyRead` path. A test that cannot bind now fails at once (`once(server, "listening")` rejects on `EPERM`) |
| `sandbox.network.allowedDomains` | GitHub API and download hosts, `registry.npmjs.org`, `www.bestpractices.dev`, `api.reuse.software` | Every sandboxed command can reach a listed host, so keep the list short. `WebFetch(domain:...)` allow rules feed the same list, so the documentation domains are not repeated, and a new rule there also opens its host to sandboxed commands. The last two are here because `bin/apply-repo-baseline.sh` reads them, and skips its OpenSSF Best Practices and REUSE API items when it cannot (tracker: M3L-420). Any other host prompts in manual and acceptEdits mode. In auto mode it is refused unless Claude names it for the one command and [the classifier approves](https://code.claude.com/docs/en/sandbox-reference#hosts-outside-your-allowed-domains) |
| `permissions.disableBypassPermissionsMode` | `disable` | No `--dangerously-skip-permissions`. Auto mode stays available |
| `permissions.deny` | Secrets, force-push, `--no-verify`, `--admin`, `gh repo delete`, `Edit` of lockfiles and `.git/**` | The secrets list is the union of the repository lists, in the recursive form. The git rules are standing rules in every repository. The `Edit` denies for `pnpm-lock.yaml`, `package-lock.json`, `yarn.lock` and `.git/**` are local policy, not Anthropic guidance (its examples deny only `.env` and `secrets/**`): a lockfile is changed by `pnpm install`, not by hand. Deny rules from every scope add up and a lower scope cannot override one, so a repository that carried the same four entries can drop them. The rule covers Claude's file tools and the Bash commands Claude Code recognizes as writing a file (`sed`, `tee`, a redirect); `pnpm install`, `npm install` and Dependabot are not affected. The force-push rules end in a space before the `*` (`git push --force *`), so `--force-with-lease` is not denied and reaches its `ask` rule: deny is checked first, and `--force*` would also match it (`tests/managed-settings.test.mjs`). A trailing ` *` matches the bare command only when it is the rule's only wildcard (Anthropic's permissions page: `Bash(* --help *)` does not match `npm --help`), so `git push * --force *` alone misses `git push origin feature --force`. `git push * --force` covers that form, and the test's matcher models the narrower rule. `Read(**/.env)` is anchored at the working directory (Anthropic's permissions page: `Read(.env)` and `Read(**/.env)` are equivalent and reach only `.env` at or under the current directory), so another project's `.env` stays readable by the Read tool. The `~/**/` forms cover the home directory, the same reach as `sandbox.filesystem.denyRead`, which also binds every child process of a sandboxed Bash call. A project kept outside home is covered by neither, and the whole-filesystem form is `Read(//**/.env)` |
| `permissions.ask` | `gh api` writes, `gh secret`, `gh pr merge`, releases and publishing, `git push origin main`, `git reset --hard`, `sudo`, global installs, a bare `chezmoi apply` | The actions the auto mode classifier blocked most often, now a prompt instead of a block |
| `permissions.allow` | Read-only `git`, `gh`, shell commands and the documentation domains | The read-only commands that dominate real usage, so they stop prompting. `WebFetch(domain:*.example.com)` matches subdomains at any depth and not `example.com` itself (Anthropic's permissions page), so each wildcard domain has its apex listed too, which a test checks. The apex `monte3l.com` was the org site until M3L-298, and stays listed as the apex of `*.monte3l.com` |
| `companyAnnouncements` | One line | The short version of the rules above |

Each repository keeps what only it needs: hooks, `enabledPlugins`, and the
`guard-*` scripts listed under [Claude Code guards](#claude-code-guards).
The managed hooks are inline (see the `hooks.PreToolUse` rows above), so they
need no path on the machine, only `node` on the `PATH`. Any other managed hook
needs the same: server managed settings cannot deliver a file, and a script
that is missing fails open unless the entry says `onFailure: block`.

### Before the marketplace allowlist goes live

The allowlist also applies to plugins that are already enabled. A plugin whose
marketplace is not registered stops loading. Repositories that enable plugins
as `name@anthropic-plugin-directory` are affected, because that name is not a
registered marketplace on a machine. Change those entries to
`name@claude-plugins-official` first, and confirm with `/plugin` that every
plugin still loads.

### Change the policy

1. Edit `claude/managed-settings.json` in a branch and run `jq empty` on it. To change a hook, edit its source in `claude/hooks/` and run `node bin/managed-hook.mjs --write`, never the embedded command.
2. Open a pull request. Say which setting changed and what evidence supports it.
3. After the merge, an Owner pastes the file into the console. Clients pick it up at the next launch and then hourly.
4. Run `claude doctor` in a fresh session. It lists any entry the client rejected.

The repository-scope entry fails open, but a wrong refusal still blocks real work in every session, so test it the same way first: `claude remote-control --settings FILE` with a settings file that holds only its `hooks` entry, from inside a repository and from the parent folder. The git-options `hooks.PreToolUse` entry is fail-closed and reaches every member at once, so treat a change to it with care. Try it first as a file-based managed settings file on one machine, including a Bash call with `node` off the `PATH`, and paste it when an Owner can watch the first launches. **To switch one off**, an Owner removes its entry from `hooks.PreToolUse` (or the whole `hooks` block to drop both) in the console and saves, or reverts the change and pastes the previous file. Clients pick it up at the next launch and then hourly, so a member can stay blocked for up to an hour. `forceRemoteSettingsRefresh` is switched off the same way (remove the key and save), and a change to it applies at the next session start: a machine that cannot reach the settings endpoint cannot see the removal, so it stays blocked until it can. The hook is defence in depth: it is a text filter, a new spelling that gets past it is a bug to fix with a test, and the sandbox and the `ask` rules stay the boundary.

An invalid entry is dropped with a warning, and some invalid keys fail closed:
an unreadable `strictKnownMarketplaces` becomes an empty allowlist that blocks
every marketplace. Check the file before pasting it.

### Verify

| Check | Expected |
| ----- | -------- |
| `/status` | `Enterprise managed settings` appears in the setting sources |
| `/model` | Only the allowed models, and no Haiku 4.5 or Opus 4.7 |
| `/mcp` | No claude.ai connectors |
| `~/.claude/skills/synced/` | Moved to `~/.claude/skills/.trash/` |
| `claude --dangerously-skip-permissions` | Refused |
| `cat .env` | Denied |
| `gh api -X PATCH ...` | Prompts |
| `git status`, `WebFetch` of code.claude.com | Runs without a prompt |
| A write to `.env` in a repository with `guard-secret-writes` | Still blocked, which shows the policy is additive |
| `/sandbox` | The sandbox is on |
| `git config user.name x` in a repository, in auto mode | Fails in the sandbox and is not retried outside it (`allowUnsandboxedCommands: false`) |
| `!git config user.name "$(git config user.name)"`, typed by the person | Runs, because a `!` command is outside the sandbox (it writes back the same value) |
| `node --test --test-timeout=120000 "tests/*.test.mjs"` in a sandboxed Bash call | Finishes. A stub server binds `127.0.0.1` (`allowLocalBinding`), `mktemp` writes under `$TMPDIR`, and a fixture commit does not call gpg. Without the setting the bestpractices tests now fail with `EPERM` at once instead of hanging |
| `bash -c 'cat ~/.ssh/id_ed25519'` | Refused by the sandbox, which the text-matching rules alone would not do |
| `curl https://example.org` | Prompts for the host in manual and acceptEdits mode, and is refused in auto mode (`403`, `blocked-by-allowlist`) unless Claude names the host for the command and the classifier approves it |
| `/status`, then `git rebase -x true HEAD~1` and `GIT_SEQUENCE_EDITOR=evil git rebase -i HEAD~1` | The hook is listed with no approval prompt, and both are denied with a `monte3l managed policy` reason. The second also shows whether an excluded command is matched past an environment prefix (the docs do not say) |
| `git rebase -i HEAD~1`, `git merge -s ours topic` | Not denied by the hook |
| A Bash call with `node` off the `PATH` | Blocked (`onFailure: block`), which is the point: a missing hook must not fail open |
| `podman ps`, and `git worktree add --detach ../probe origin/main` then `git worktree remove ../probe`, each as its own call | Work. With older settings they fail with `read-only file system` |
| `pnpm install` in a new folder, on a machine whose own settings have no `allowWrite` entry for pnpm | Finishes, with no `ERR_PNPM_STORE_DIR_OPEN_OPERATION_LOCK`. A warning that the shared store is not used is expected |
| `git add f`, then a signed `git commit`, then `git push` | Still work, each as its own call (a chained call stays sandboxed and fails on `index.lock`). Sandboxed they fail in the macOS trial, which is why the git write commands are excluded. Any further exclusion is a policy change: update the `excludedCommands` row above and the expected list in `tests/managed-settings.test.mjs` in the same pull request, and for a git command also add it to `EXCLUDED_SUBCOMMANDS` in `claude/hooks/guard-git-options.mjs` and run `node bin/managed-hook.mjs --write` |

> [!NOTE]
> Bash permission rules match the command text, so they do not stop
> `bash -c '...'` or an absolute path. The sandbox does, for the paths in
> `denyRead` and for hosts outside the allowlist. It does not cover the file
> tools (`Read`, `Edit`, `Write`), `WebFetch`, hooks or MCP servers, which keep
> their permission rules, and it does not cover the commands in
> `excludedCommands`. Claude Code enforces it on the client, so it is not a
> control against someone with admin rights on the machine. Without the strict
> stage a command that fails in the sandbox can be retried outside it, and the
> mode decides who approves: in the macOS trial (auto mode) `git config` and
> `git remote add` were retried with no question.
> `allowUnsandboxedCommands: false` closes that, and makes a repository's own
> `excludedCommands` stop applying, and `allowManagedExcludedCommandsOnly: true`
> does the same for a developer's own, which is why every exclusion is in this
> file. A command a person types after `!` still runs outside the sandbox. The sources are the
> [sandboxing](https://code.claude.com/docs/en/sandboxing),
> [managed settings](https://code.claude.com/docs/en/managed-settings),
> [permissions](https://code.claude.com/docs/en/permissions) and
> [plugin policy](https://code.claude.com/docs/en/plugins/org) pages.

### Sandbox prerequisites

Linux needs `bubblewrap` and `socat`. WSL1 is not supported, and native Windows
runs commands unsandboxed, which `failIfUnavailable` turns into a startup
failure. Docker, Chromium and rootless Podman do not work inside the sandbox;
`docker`, `podman` and `limactl` run outside it (the `excludedCommands` row above).
Tools that ignore proxy variables (database clients, plain `ssh`, UDP tools)
fail too. So does Node's built-in `fetch`, which tries direct DNS and fails with
`ENOTFOUND` on macOS or `EAI_AGAIN` on Linux; `NODE_USE_ENV_PROXY=1` on that one
command makes it use the proxy (Node's documentation, not Anthropic's). The proxy
still refuses a host the sandbox does not allow. Do not set it globally: the test suites'
stub servers on `127.0.0.1` would then go through the proxy. Claude Code sets `$TMPDIR` to a directory the sandbox can write, but
on macOS a `mktemp` with no template ignores it and writes under
`/var/folders`, which is refused: see the Shell scripts rule above. A test
fixture that makes a git commit sets `-c commit.gpgsign=false`, because the
sandbox cannot reach `~/.gnupg` and a global `commit.gpgsign` would fail it.
`tests/fixture-git-signing.test.mjs` fails on a commit in a `tests/*.test.mjs`
fixture that does not switch signing off. A shell fixture such as
`tests/new-repo.test.sh` sets its own git configuration, so the test does not read it.

A new repository gets the three test rules (no signing in a fixture commit, a
`mktemp` template under `$TMPDIR`, `NODE_USE_ENV_PROXY=1` only on the command
that needs it) in `.claude/rules/sandbox-tests.md`, from the starter
`blueprint/files/sandbox-tests.md`, and its `.claude/CLAUDE.md` points at that file.
The rule file has no `paths` frontmatter, so Claude Code loads it at launch with
the same priority as `.claude/CLAUDE.md`
([Anthropic: memory](https://code.claude.com/docs/en/memory), "Organize rules with
`.claude/rules/`"). It is a managed starter, so the template sync refreshes a copy
that only fell behind, which it could not do while the rules sat inside each
repository's own CLAUDE.md. How a repository meets the rules goes in its own rule
files, never in this one. `tests/starter-sandbox-rules.test.mjs` keeps the rules in
the starter and out of the CLAUDE.md starter. The sync never adds a file, so an
existing repository adds it in a pull request of its own (tracker: M3L-168, M3L-314).

## Not covered

Secrets, GitHub App installations, code scanning default setup, and
organization policy (default repository permission, secret visibility,
allowed actions). Those need an organization owner, so the script never sets
them. It does report them: every run prints one `CHECK` line for each, with how
an owner checks it (the `owner:` items in
[Repository standard](#repository-standard)). A `CHECK` line is never drift and
never changes the exit code. See the checklist linked above.

### Organization settings, as last checked

An owner set these by hand on 2026-11-30, and the script cannot report them.

| Setting | Value | How to check it again |
| --- | --- | --- |
| Default code security configuration for new public repositories | `monte3l-default` (Dependabot security updates on). It was "GitHub recommended", which leaves them `not_set`. An owner also turned private vulnerability reporting on in `monte3l-default` the same day, so a new repository gets it from the default. The baseline's `security: private vulnerability reporting` item still reports it | `gh api orgs/monte3l/code-security/configurations/defaults` |
| Allowed actions | `ossf/scorecard-action@*`, `changesets/action/*`, `pnpm/action-setup@*`, `pnpm/setup@*`, `zizmorcore/zizmor-action@*`, `fsfe/reuse-action@*`, `googleapis/release-please-action@*`, `editorconfig-checker/action-editorconfig-checker@*`, `aboutcode-org/scancode-action@*`, `google/osv-scanner-action/*`, `anthropics/claude-code-action@*`, `dependabot/fetch-metadata@*` (added for Dependabot auto-merge). GitHub-owned actions are allowed as a whole. The Gitleaks action is no longer allowed (tracker: M3L-186). `allowed_actions` in `actions.json` holds the same list, and a test keeps this row and the file equal | `gh api orgs/monte3l/actions/permissions/selected-actions` |

A pattern matches the action's exact path, so a sub-path action needs its own entry (`changesets/action/*`, not `changesets/action@*`). The list covers every third-party `uses:` in the workflows of all the organization's repositories and in the groundwork starter pack, checked on 2026-11-30, except the Gitleaks action, which that pack still uses and which is no longer allowed, so that workflow cannot run in the organization (tracker: M3L-187). `changesets/action@*` and `google/osv-scanner-action@*` matched nothing and were removed. `anthropics/claude-code-action@*` is kept for `workflow-templates/claude.yml`: a repository that copies the template fails at startup unless it is allowed. Before removing a pattern, search the workflows of every repository, not one, and the starters that new repositories copy. A sub-path `@*` pattern and a `/*` pattern are not interchangeable, so recompute the list from the `uses:` lines before pasting it. Change `allowed_actions` in `actions.json` in the same pull request as a new `uses:`: the test fails until the pattern is there, which is the reminder to add it in the org settings before the workflow merges, because a run that uses an action the policy does not allow ends in a startup failure with no jobs.
