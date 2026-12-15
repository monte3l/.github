---
name: creating-projects
description: >-
  Scaffold a new monte3l project end to end: register it in this repo, prepare
  the project folder on the developer's machine, help the owner write the
  documents, then create the GitHub repository from the org blueprint with
  bin/new-repo.sh. Stops before the groundwork bootstrap. Use only for
  /creating-projects NAME. Creates a repository and changes org settings, so it
  asks before every step that mutates anything.
disable-model-invocation: true
argument-hint: NAME
---

# creating-projects

Takes a project name to a repository that follows the org baseline and holds the
owner's own documents, in a folder that is already the checkout on this machine.
This is the **scaffolding phase**. The groundwork bootstrap (`@monte3l/groundwork`,
which will see an existing project and run in adopt mode) comes after it and is out
of scope: never run it from here.

The path is `blueprint/new-project.md`; this skill adds the preflight, the
confirmations and the interview. Run it from a worktree of this repository
(`monte3l/.github`), because the registration is a pull request here. The shared
checkout is read-only by rule (`guard-shared-checkout.mjs`), so `EnterWorktree` first.

## Why the order is what it is

The documents are written **before** the repository exists. The first push is the
only one that skips the `main` ruleset, and the ruleset requires `verify`, which
fails on purpose until the bootstrap. A pull request adding the documents afterwards
could not merge. So: folder first, documents next, repository last. `--apply` enforces
it by refusing while a gated document still has a placeholder.

## Rules

- **Confirm each mutating step on its own.** Registering, preparing the folder,
  each document write, `--apply`, the sync pull request and the workspace file each
  get their own yes. An answer to one never covers the next: the steps change
  different things and some cannot be undone (a created repository, organization
  secrets shared).
- **Show the plan before `--prepare` and before `--apply`.** `new-repo.sh` with no mode
  renders everything and creates nothing. The user decides from that output, not from
  your summary of it.
- **Never invent project content.** The documents are the owner's words. Ask,
  write what they say, and leave a placeholder rather than fill it with a guess.
- **Never delete a starter file.** `--apply` counts a missing file as a different set
  of options and refuses. A file the owner does not want goes in a pull request after
  the first push.
- **Never weaken signing or sign-off.** The `main` ruleset rejects unsigned commits,
  so turning `commit.gpgsign` off only moves the failure to merge time. Fix the key.
- **Every commit is `git commit -s`** (DCO sign-off) and signed. Write the command
  out with `-s`, even when `/writing-commits` does it.
- **This repository is public.** Put no per-repository detail in an issue, PR
  comment or log here beyond the registration itself.
- **Never merge a pull request yourself.** `gh pr merge` asks, and the user merges.

## Phase 0: Inputs and preflight (read-only)

Take NAME from the argument; if it is missing, ask. Collect, asking only for what is
not already clear:

| Input | Values | Notes |
| --- | --- | --- |
| kind | `library`, `plugin`, `simple` (from `.kinds` in `blueprint/bootstrap.json`) | Without one, the release items report drift |
| `--claude` | yes/no | Adds `claude.yml`, which needs a secret |
| `--private` | yes/no | On the Free plan the ruleset and two other items cannot exist, and the baseline prints SKIP for them. That is not drift |
| `--docs` | yes/no | A docs site: vendors the design and needs npm and gh 2.81 or later |
| site, card, description, topics | text | Go in `blueprint/projects.json`; wording rules are in `blueprint/README.md`, "Descriptions" |

Use the same options at `--prepare` and `--apply`. Then check, and stop at the first
failure with the fix command:

1. `gh auth status` lists `repo`, `workflow` and `admin:org` scopes
   (`gh auth refresh -s <scope>`).
2. `git config commit.gpgsign` is `true`, a signing key is set and `user.email` is set.
3. `node --version` matches `.node-version`; `jq` exists. For `--docs` also `npm` and
   `gh release verify --help` working.
4. `gh api repos/monte3l/NAME` answers 404. If the repository exists, stop:
   `new-repo.sh` only creates. Offer `bin/apply-repo-baseline.sh monte3l/NAME`
   (read-only) and `/org-drift`.
5. `$M3L_ROOT/NAME` (else `~/workspaces/monte3l/NAME`) does not exist or is empty.
   If it holds files, stop and ask: `--prepare` refuses a folder that is not empty.

## Phase 1: Register the project (pull request, merges first)

`new-repo.sh` refuses a name that is not in `blueprint/projects.json`, and reads it
from the checkout, so the registration lands on `main` before the folder is prepared.

1. Skip this phase if NAME is already in `projects.json` and in the profile table. Say so.
2. In a worktree off a freshly fetched `origin/main` (leave unrelated changes where
   they are), add the `projects.json` entry (`repo`, `site`, `card`, `description`,
   `topics`) and the row in `profile/README.md`: the description, a full stop, then the
   site link. Follow the entries already there.
3. Validate: `jq empty blueprint/projects.json`,
   `node bin/check.mjs` (runs the parity check) and
   `node --test "tests/*.test.mjs"`.
4. Commit with `/writing-commits`, open the pull request with `/creating-prs`, watch
   it with `/watching-pr-checks`.
5. Wait for the user to merge it. Then `/finishing-work`, so the next phases run from a
   fresh `origin/main`.

## Phase 2: Prepare the folder (local only)

From a worktree on fresh `origin/main`, run `bin/new-repo.sh NAME [flags]` with **no
mode**. Show the user the whole output: the files, the five documents to write, any
warning (signing, an existing DNS record for `--docs`, no kind, private). Then ask, and on
a yes run `bin/new-repo.sh NAME [flags] --prepare`.

It makes the project folder, writes every starter into it and, for `--docs`, vendors the
design. It creates **no** git repository and nothing on GitHub, so it needs no
organization-level confirmation, but it is still its own yes. A `--prepare` that fails
half way removes the folder it made; read the message and run it again.

## Phase 3: The documents (the owner's words)

The five gated documents hold `{…}` placeholders, and `--apply` refuses until none is
left. Interview the owner one document at a time and write only what they say:

| File | Ask for |
| --- | --- |
| `README.md` | What it is, who it is for, how to start, how to work on it |
| `ROADMAP.md` | The five sections; `blueprint/tracking.md` says what each holds |
| `SECURITY.md` | What the project covers and where its main risk is, which versions are supported, who maintains it, and what it does and does not guarantee. The advisory link is already filled. It is gated because the baseline reports a leftover prompt as drift, and on a public repository a later pull request to fix it is blocked by the red `verify` |
| `docs/design.md` | Context, goals, non-goals, users, approach, open questions |
| `.claude/CLAUDE.md` | One sentence on what it is, and what Claude cannot find by reading the code. Keep it short (Anthropic advises under 200 lines). Leave `## Commands` as the comment: the bootstrap fills it. If the owner wants a section the starter lacks, `blueprint/claude-md-reference.md` says when it earns its lines |

Each write is its own yes. Code in a fenced block or between backticks is never a
placeholder, so the owner's examples are safe. Optional and not checked: any other
placeholder the plan lists under "fills these in later". Decision records go to the owners'
private Confluence space, not the folder.
For `--kind plugin`, copy `blueprint/files/check-plugin-metadata.mjs` to `tools/ci/` in
the folder by hand, never to the plugin root's `bin/`.

After each document, re-run the plan (no mode): it reads the folder as it is and lists
what is still blocking. Go on when it says nothing blocks.

## Phase 4: Create the repository

From the same worktree of this repository:

1. Run `bin/new-repo.sh NAME [flags]` (no mode) once more and show the output, including
   the order of steps. It also says whether `--apply` would refuse (a placeholder, a file
   missing because the options differ, a folder that is already a git repository).
2. Ask for explicit confirmation. The script changes organization settings (it adds the
   repository to four Apps and shares organization secrets), not only the new repository.
3. On a yes, run `bin/new-repo.sh NAME [flags] --apply --yes`. `--yes` is needed because
   there is no terminal to ask on; the user's answer here stands in for the prompt, and
   `.claude/settings.json` asks once more.
4. Read the exit code:

   | Exit | Meaning | What to do |
   | --- | --- | --- |
   | 0 | Done, check clean | Continue |
   | 1 | Done, with leftovers | Normal for a public repository (Scorecard alerts, REUSE and bestpractices.dev registration). List them, continue |
   | 2 | An input was refused, nothing created | Fix the input (write the document, restore the file) and run again |
   | 3 | A call failed | Relay the script's recovery block exactly. If the repository already exists, never re-run `--apply`: it would refuse. Offer the recovery commands one at a time, each with its own yes (`apply-repo-baseline.sh ... --apply` changes settings), then carry on. If it failed before the repository existed, the script removed the `.git` it made, and `--apply` can run again |

5. Keep the script's "What is left for a person" list and the `syncEntry` line. After an
   exit 3 the script may not have printed them:
   `node bin/bootstrap-render.mjs NAME [same flags] --out <empty scratch dir>` prints the
   same `syncEntry` and `todo` as JSON, offline.

The folder is now the repository's main checkout, with `origin` and an upstream. There
is nothing to clone and no hook to wire: `.claude/settings.json` shipped wired.

## Phase 5: Sync entry (second, small pull request)

Add the `syncEntry` to `repos` in `blueprint/sync.json`; for `--docs`, also add NAME to
`consumers` in `blueprint/design-system.json`. Validate with
`node bin/check.mjs`, then commit and open the pull request as
in Phase 1. The registration could not carry it, because the repository did not exist.

## Phase 6: The developer's machine

Each step is confirmed on its own.

1. **Identity.** `git -C <root>/NAME config user.email` and `commit.gpgsign`: the folder
   uses the global config. Warn if the email is not the one the user signs with. Never
   edit global git config unasked.
2. **Workspace file.** If `<root>/monte3l.code-workspace` has no folder for NAME, offer to
   add `{"path": "NAME"}`. It sits outside every repository, so ask first.
3. **Later changes** never happen in the new main checkout (the worktree guard blocks
   it): `bin/wt.sh NAME <branch>` prints the worktree path.

## Phase 7: Report

End with one table of what was done and what is left:

| Step | State |
| --- | --- |
| Registered in `.github` | PR link, merged or open |
| Folder prepared, documents written | path |
| Repository created | URL, exit code |
| Sync entry | PR link |
| Workspace entry, identity | done or left |

Then the leftovers for a person (REUSE and bestpractices.dev registration, Scorecard
alerts, any `MANUAL` lines, unmerged pull requests) and the closing read-only check:

```sh
bin/apply-repo-baseline.sh monte3l/NAME
```

Exit 1 means drift; some is expected on day one. Do not run `--apply` on the baseline to
clear it without asking: it changes repository settings. Close by saying the scaffolding
is done, that `verify` still fails on purpose, and that the **groundwork bootstrap is the
next phase** and was not run.
