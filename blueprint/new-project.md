# Starting a new project

A new `monte3l` project takes one pull request in this repository to register it,
a local folder that you fill, one script run that creates the GitHub repository,
and one small follow-up pull request. This page is the whole **scaffolding
phase**, with the commands, in the order they run. The groundwork bootstrap
comes after it and is not covered here. The script's own options and the order of
its steps are in [New repository](README.md#new-repository).

In Claude Code, `/creating-projects NAME` walks the same steps and asks before
each one that changes something. Everything below can be done without it.

> [!NOTE]
> The order matters. The script reads the project's description, topics and site
> from `blueprint/projects.json` in the checkout it runs from, so the registration
> must be merged to `main` **before** the folder is prepared.

> [!IMPORTANT]
> The documents go in the first push, before the repository exists. That push is
> the only one that skips the `main` ruleset, and the ruleset then requires
> `verify`, which fails on purpose until the groundwork bootstrap. A pull request
> that adds the documents afterwards could not merge.

## The path at a glance

In this page, **the monorepo root** is `~/workspaces/monte3l` (or `$M3L_ROOT`),
the folder that holds every project's main checkout, **the project folder** is
`NAME` under it, and **a worktree of `.github`** is a folder made with
`git worktree add` or `EnterWorktree` from `~/workspaces/monte3l/.github`.
Commands that name a path start from the folder the step says.

| Step | Run from | Changes | Who |
| --- | --- | --- | --- |
| 1. Decide and check | Any directory | Nothing | You |
| 2. Register the project | A new worktree of `.github` | `projects.json`, `profile/README.md` | You write and merge, checks run themselves |
| 3. Prepare the folder | A worktree of `.github` on fresh `origin/main` | The project folder, locally | The script, no confirmation needed |
| 4. Write the documents | The project folder | README, ROADMAP, SECURITY, `docs/design.md`, `.claude/CLAUDE.md` | You |
| 5. Create the repository | The same worktree of `.github` | A repository, App installations, shared secrets, its settings | The script, after one confirmation |
| 6. Add the sync entry | A second new worktree of `.github` | `sync.json` | You write and merge |
| 7. Set up your machine | The monorepo root | A workspace entry, a worktree | You |
| 8. Check the result | Any worktree of `.github` | Nothing | The script, read-only |

## 1. Decide and check

Decide these before you start. They are the script's inputs.

| Input | Values | Notes |
| --- | --- | --- |
| Name | `m3l-` plus a short word | Must not exist yet, on GitHub or as a folder |
| `--kind` | `library`, `plugin` or `simple` | Adds the release configuration. Without one the release items report drift |
| `--claude` | on or off | Adds `claude.yml`. The `ANTHROPIC_API_KEY` secret is not an organization secret, so you add it to the repository yourself |
| `--private` | on or off | On the Free plan the ruleset and two other items cannot exist, and the baseline prints `SKIP` for them. That is not drift |
| `--docs` | on or off | Adds a docs site and vendors the design |
| Site, card line, description, topics | Text | The wording rules are in [Descriptions](README.md#descriptions) |

Use the same options at steps 3 and 5. `--apply` refuses a folder that lacks a
file the options render, which is what a different set of options looks like.

Then check your machine. **Run from:** any directory. Each command should succeed before you go on.

```sh
gh auth status                       # lists the repo, workflow and admin:org scopes
gh auth refresh -s admin:org         # only if a scope is missing (repeat with -s workflow, -s repo)

git config commit.gpgsign            # must print true
git config user.signingkey           # must print a key
git config user.email                # must be the address you sign with

node --version                       # must match the major version in .node-version
jq --version
gh api repos/monte3l/NAME            # must answer 404: the repository must not exist
ls ~/workspaces/monte3l/NAME         # must not exist, or be empty
```

`--docs` also needs `npm` and gh 2.81 or later (`gh release verify --help` must
work). You must be an organization owner, because `--apply` changes
organization settings.

> [!WARNING]
> Never turn `commit.gpgsign` off to get past a failure. The `main` ruleset
> rejects unsigned commits, so that only moves the failure to merge time. Fix the
> signing key instead.

## 2. Register the project

The script refuses a name that is not in `blueprint/projects.json`, and the
profile page lists every project, so both change in one pull request.

**Run from:** the main checkout of `.github` for the first block, which only creates the worktree, and then from the new worktree
for everything else in this step. Never edit in the main checkout (a hook blocks edits there):

```sh
cd ~/workspaces/monte3l/.github
git fetch origin
git worktree add .claude/worktrees/register-NAME -b chore/register-NAME origin/main
cd .claude/worktrees/register-NAME
```

In Claude Code, use `EnterWorktree` instead.

Add an entry to `blueprint/projects.json`, following the ones already there:

```json
{"repo": "m3l-NAME", "site": "https://NAME.monte3l.com", "card": "…", "description": "…", "topics": ["…"]}
```

Add a row to the table in `profile/README.md`: the description, a full stop,
then the link to the site. A repository with no docs site leaves `site` out of
its entry, and its row ends at the full stop. The card line, description and topics have
[wording rules](README.md#descriptions) that `bin/doc-parity.mjs` enforces.

Validate, then commit with a sign-off and open the pull request. **Run from:** the worktree
`~/workspaces/monte3l/.github/.claude/worktrees/register-NAME`:

```sh
jq empty blueprint/projects.json
node bin/check.mjs                                  # runs the parity check that compares the two files
node --test "tests/*.test.mjs"                      # about a minute

git add blueprint/projects.json profile/README.md
git commit -s -m "chore(projects): register m3l-NAME"
git push -u origin chore/register-NAME
gh pr create --fill
gh pr checks --watch
```

`-s` adds the DCO sign-off, and your signing key signs the commit. Both are
required. Merge the pull request when the checks are green, then update the main checkout
(**run from:** `~/workspaces/monte3l/.github`, not the worktree):

```sh
cd ~/workspaces/monte3l/.github
git pull
```

Skip this step if the name is already in `projects.json` and in the profile
table.

## 3. Prepare the folder

**Run from:** a worktree of `.github` on fresh `origin/main`, with the registration in it. You can create one
the way step 2 does, with a name such as `create-NAME`; the script locates `blueprint/` relative to its own file, so
it must be run as `bin/new-repo.sh` from that worktree.

First run the script with no mode. It checks every input, renders every file into a
temporary directory and prints what it would do. It creates nothing.

```sh
bin/new-repo.sh m3l-NAME --kind plugin                       # add --claude, --private or --docs as decided
```

Read the whole output: the files, the documents you will write, the list of what is left for
a person, and any warning (signing, an existing DNS record for `--docs`, no
kind, private). Then create the folder:

```sh
bin/new-repo.sh m3l-NAME --kind plugin --prepare             # the same options
```

This makes `~/workspaces/monte3l/m3l-NAME` (or `$M3L_ROOT/m3l-NAME`) and writes
every starter into it. It is **not** a git repository yet, so you can edit it in
place, and nothing is created on GitHub. It refuses a folder that exists and is not
empty. For `--docs` it also vendors the design from the pinned m3l-design release.

## 4. Write the documents

**Run from:** the project folder, `~/workspaces/monte3l/m3l-NAME`. Five documents hold
placeholders in braces, and `--apply` refuses until none is left. Write them in your own
words: nothing is filled in for you.

| File | What goes in it |
| --- | --- |
| `README.md` | What the project is, who it is for, how to start, and how to work on it. [GitHub: About READMEs](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes) |
| `ROADMAP.md` | The five sections. [Tracking work](tracking.md) says what each holds |
| `SECURITY.md` | The policy: what the project covers, which versions are supported, who maintains it, and what it does and does not guarantee. The advisory link is already filled. The baseline reports any prompt left as drift, and a later pull request could not fix it on a public repository |
| `docs/design.md` | The brief: context, goals, non-goals, users, approach, open questions. It is the first thing the groundwork bootstrap and a new contributor read |
| `.claude/CLAUDE.md` | One sentence on what the project is, and what Claude cannot find by reading the code. Keep it short: Anthropic advises under 200 lines ([memory](https://code.claude.com/docs/en/memory), [best practices](https://code.claude.com/docs/en/best-practices)). The `## Commands` section stays a comment until the bootstrap fills it |

Do not delete a file the starters wrote: `--apply` counts it as missing and refuses. Remove one you do not
want in a pull request after the first push. Optional, and not checked: any other placeholder
the output lists under "fills these in later". Code in a Markdown block or between backticks
is never a placeholder. `.claude/settings.json` needs nothing: it is finished as it is.
Decision records are not scaffolded: they are kept in the owners' private Confluence space.

To see what is left at any time (read-only), run the script with no mode again:

```sh
bin/new-repo.sh m3l-NAME --kind plugin                       # from the worktree of .github
```

For `--kind plugin`, also copy `blueprint/files/check-plugin-metadata.mjs` from `.github` to
`tools/ci/` in the folder by hand (never to the plugin root's `bin/`, see [Claude Code plugins](README.md#claude-code-plugins)).
From then on the template sync refreshes that copy when it falls behind the starter.
Run it from `verify`, with `claude plugin validate --strict .`, when `verify` gets its real checks (that is not
scaffolding): the baseline reports `plugin: validate` and `plugin: metadata check` until both run.

## 5. Create the repository

**Run from:** the same worktree as step 3.

> [!WARNING]
> `--apply` creates a repository and changes **organization** settings: it adds
> the repository to four Apps and shares organization secrets with it. It cannot
> be undone by re-running it.

```sh
bin/new-repo.sh m3l-NAME --kind plugin --apply               # same options as step 3; asks once on a terminal
```

In a session with no terminal, add `--yes` after you have confirmed.

With `--apply`, in this order, the script:

1. Refuses, before anything is created, a folder that does not exist, is already a git repository, lacks a file
   these options render, or still has a placeholder in one of the five documents.
2. Asks once.
3. Makes the folder a git repository, runs the lockfile check and the docs gate (`--docs`), makes one signed-off commit
   and creates the repository.
4. Adds the repository to the `monte3l-release`, `monte3l-env-janitor`,
   `monte3l-audit` and `monte3l-sync` Apps.
5. Shares the organization secret with it, creates the `release` environment
   (limited to `main`) and turns on immutable releases when there is a kind. The
   release App's two keys are then yours to set in that environment.
6. Pushes `main`. The ruleset does not exist yet, so this is the one direct push
   the repository ever gets, and it carries your documents.
7. Sets the topics from `projects.json`.
8. Applies the baseline (settings, ruleset, labels).
9. Runs the baseline check and prints what is left for a person.

The folder is now the repository's main checkout, with `origin` and an upstream. There is no clone to make.

Keep the output. You need the **`syncEntry`** line and the list of what is left.

| Exit | Meaning | What to do |
| --- | --- | --- |
| 0 | Done, the check is clean | Continue |
| 1 | Done, with leftovers | Normal for a public repository: the Scorecard alerts and the reuse.software and bestpractices.dev registrations cannot be settled on day one. Continue |
| 2 | An input was refused, nothing was created | Fix the input and run again |
| 3 | A call failed | The message says how to finish by hand. **Do not run `--apply` again** once the repository exists, because it would refuse: the repository already exists. A call that failed before the repository existed removed the `.git` it made, so then you can run `--apply` again |

After an exit 3 the script may not have printed the `syncEntry` and the list. This
prints them as JSON, offline, into a scratch directory (run from the same worktree):

```sh
node bin/bootstrap-render.mjs m3l-NAME --kind plugin --out "$(mktemp -d)"
```

To see how far a repository is from the baseline at any time, or to fix drift
after a failure (read the diff first, `--apply` changes settings), run from the same worktree:

```sh
bin/apply-repo-baseline.sh monte3l/m3l-NAME                  # read-only; exit 1 means drift
bin/apply-repo-baseline.sh monte3l/m3l-NAME --dry-run        # also prints each gh api call
bin/apply-repo-baseline.sh monte3l/m3l-NAME --apply          # changes the repository
```

## 6. Add the sync entry

The registration pull request could not carry this, because the repository did
not exist yet. **Run from:** a new worktree of `.github` off fresh `origin/main` (made like step 2, for example
`.claude/worktrees/sync-NAME`, branch `chore/sync-NAME`), not the step 2 worktree. Add the `syncEntry` the
script printed to `repos` in `blueprint/sync.json`. It says which flags the
repository uses and where its starters live when they differ from the default.

```sh
node bin/check.mjs                                         # runs sync-parity
git add blueprint/sync.json
git commit -s -m "chore(sync): add m3l-NAME"
git push -u origin chore/sync-NAME
gh pr create --fill
```

For a repository with a docs site, also add its name to `consumers` in
`blueprint/design-system.json`, so a new `m3l-design` release opens its re-sync
pull request there.

## 7. Set up your machine

**Run from:** the monorepo root, `~/workspaces/monte3l` (or `$M3L_ROOT`), for every command and file in this step.
The project folder is already the checkout, so check only what it inherited:

```sh
git -C m3l-NAME config user.email                           # the folder uses the global config:
git -C m3l-NAME config commit.gpgsign                       # check both, never edit the global one
```

Add the project to `monte3l.code-workspace`, which sits outside every
repository:

```json
{"path": "m3l-NAME"}
```

Never edit in the project's main checkout again: the worktree guard, which is wired from the first push, blocks it.
For every later change run `wt.sh`, which prints the worktree path under `m3l-NAME.wt/`:

```sh
.github/bin/wt.sh m3l-NAME chore/first-change
```

## 8. Check the result

```sh
bin/apply-repo-baseline.sh monte3l/m3l-NAME
```

**Run from:** any worktree of `.github`, for example the one from step 3, because the script lives in
`.github/bin/`. It is read-only. Exit 1 means drift, and some is
normal on day one: the output names the items. Do not run `--apply` to clear it
without reading what it changes.

Besides the settings, it reports these items about the repository's own files.
The standard behind each is in [Repository standard](README.md#repository-standard):

| Item | What it wants |
| --- | --- |
| `ScanCode: last run` | The last run of the ScanCode workflow succeeded. It prints `SKIP` while a run is in progress |
| `pull request template: org checklist` | No template of its own, or one that keeps the org's three items: the sign-off, the Conventional Commit title and the regression test |
| `build output: dist not committed` | No `dist/` in the repository |
| `Dependabot: lockfile folders` | Every folder with a lockfile has an `npm` entry in `dependabot.yml`, or an exemption with its reason in `blueprint/dependabot-exemptions.json` |
| `plugin: root CLAUDE.md`, `plugin: marketplace.json`, `plugin: validate`, `plugin: metadata check` | Only for a plugin repository: no root `CLAUDE.md`, no `marketplace.json`, and the two checks from step 4 run in a workflow |

What a person still does, outside this flow:

- Register the repository at reuse.software and bestpractices.dev.
- Triage the Scorecard alerts from the first run of a public repository.
- Read any `MANUAL` lines the script printed. The App installation can be
  refused for a token that is not a classic one, and is then listed under
  organization settings, GitHub Apps, Configure, repositories.
- Merge the pull request from step 6.

## What comes next

Scaffolding ends here. The repository follows the org baseline, holds your documents, and its
`verify` check still fails on purpose. The **groundwork bootstrap** is the next phase: because the
folder is not empty and is a git repository, `@monte3l/groundwork` runs in adopt mode, which surveys
the repository read-only and reconciles it file by file with `/customize`. The placeholder `verify`
step and the `## Commands` section of `.claude/CLAUDE.md` are left for that phase. Nothing on this page runs it.

> [!NOTE]
> This repository is public. Keep per-repository detail out of its issues, pull
> request comments and logs, beyond the registration itself.
