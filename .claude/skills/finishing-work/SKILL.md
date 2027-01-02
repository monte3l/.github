---
name: finishing-work
description: >-
  Runs the post-merge close-out tail creating-prs doesn't: verifies the PR
  actually merged, returns to main and pulls, deletes the merged local
  branches, prunes stale remote refs, and prompts for a work log. Use for
  /finishing-work, "clean up after this PR", "the PR merged, wrap this up",
  "delete the merged branches", "prune stale remote refs", or when a merged
  branch or stale refs linger -- even when it sounds like a one-line git
  command, because deleting a branch that never merged loses work and this
  skill checks first. Also has a sweep mode for every organization
  repository at once: "clean up merged worktrees and branches in all org
  projects", "discard the worktrees in the sibling repos". GitHub stance: gh
  CLI.
---

# finishing-work

`creating-prs` ends with an open, mergeable PR that a person merges. It does
not check whether that merge actually happened, let alone clean up
afterward. Left undone, that residue accumulates silently: a stale local
branch, stale remote-tracking refs, an orphaned dispatch journal in the
scratchpad. This skill is that missing owner.

## Steps

### 1 — Confirm the PR actually merged

Don't assume "the user said it merged" is enough — verify:

```bash
gh pr view --json state,mergedAt,headRefName,baseRefName
```

- `state: "MERGED"` with a non-null `mergedAt` → proceed.
- `state: "OPEN"` → stop; the merge decision hasn't been made yet. Say
  that a person still has to merge it, and offer `/watching-pr-checks`.
- `state: "CLOSED"` with a null `mergedAt` → stop; the PR was closed without
  merging. Ask whether the branch should still be cleaned up (abandoned work)
  or left alone.

Record `headRefName` — every later step operates on this branch, not
whatever the user typed.

### 2 — Check for a linked worktree

`headRefName` may be checked out in a linked worktree (created by
`claude --worktree`, the `EnterWorktree` tool, or `git worktree add`) rather
than in the main checkout directly — check before assuming otherwise:

```bash
git worktree list --porcelain
```

If a worktree has `headRefName` checked out:

- **If the session entered it via `EnterWorktree`/`--worktree` and is still
  there**, use the `ExitWorktree` tool (keep, don't remove — removal happens
  safely in Step 4, after the merge-ancestry check) to return to the main
  checkout **first**. `git checkout main` below fails outright ("already used
  by worktree") because `main` is already checked out in the main worktree —
  git refuses to check out the same branch in two places at once, regardless
  of which branch the other worktree happens to be on. (If the session
  merely `cd`'d into a plain `git worktree add` checkout — no `EnterWorktree`
  involved — `ExitWorktree` has nothing to exit; just `cd` back to the main
  checkout instead.)
  After `ExitWorktree`, run `git config core.bare`: Claude Code's worktree
  tools have been reported to leave it `true` in a normal repository's shared
  config (anthropics/claude-code#58345, #69802), which breaks `git status`
  here. If it prints `true`, run `git config --local core.bare false` before
  going on.
- Otherwise, no action needed yet — just remember the worktree's path for
  Step 4.

### 3 — Return to `main` and pull

```bash
git checkout main
git pull
```

Skip this if already on `main` with nothing to pull.

### 4 — Delete the merged branch

**Before removing anything, confirm no backgrounded command (a `git push`,
a verify run, or similar) is still running against the branch you're about
to delete.** Once a PR has GitHub auto-merge armed, a `git push` updating it
after opening is racing the merge, not safely queued behind it. If a
follow-up commit must land in the **same** PR, verify the push landed and the
PR still shows it as HEAD **before** proceeding, or accept it may need a
follow-up PR instead.

Squash-merged branch commits are never ancestors of `main`, so "the PR
merged" does not mean every commit on the branch landed. Run `git log
<branch> ^origin/main --oneline` before any branch-deleting cleanup — a
non-empty result is a commit about to be abandoned, not noise.

**If Step 2 found a linked worktree for this branch, remove it before
deleting the branch** — `git branch -d`/`-D` refuses a branch that's still
checked out anywhere. `status --porcelain` only reports tracked and
untracked-but-not-ignored changes — it says nothing about a gitignored file
that only exists in this worktree (a `.env`, an in-progress scratch file),
so **confirm with the user before running `remove`**, the same as `unlock`,
rather than treating an empty `status --porcelain` alone as proof there's
nothing to lose:

```bash
git -C <worktree-path> status --porcelain   # must be empty; investigate first if not
git worktree unlock <worktree-path>          # only if locked, and only after confirming with the user
git worktree remove <worktree-path>          # confirm with the user first -- see above
git worktree prune
```

**Run each `git worktree` command as its own Bash call, outside the
sandbox.** The Claude Code sandbox leaves the repository's `.git/worktrees`
read-only, apart from the worktree the session itself is in. A sandboxed
`git worktree remove` of any other worktree deletes its files first and then
fails on `.git/worktrees/<name>`, which leaves it half removed (M3L-166). The
managed policy lists `git worktree remove *` and `git worktree prune` in
`sandbox.excludedCommands`, but an exclusion applies only when every command
in the call matches it, so a `git worktree remove x && git worktree prune`
stays sandboxed. Use the plain form, from inside the repository:
`git -C <repo> worktree remove <path>` and `cd <repo> && git worktree remove
<path>` both stay sandboxed (M3L-173), because the entry matches only when
`worktree` is git's first argument and Claude Code keeps any call with a `cd`
in the sandbox. To clean up another repository, `cd` into it in a call of its
own, then run the `git worktree` command in the next call.
`git worktree unlock` is not excluded: if it fails on
`Operation not permitted`, the managed policy's strict sandbox
(`allowUnsandboxedCommands: false`) ignores a retry outside it, so ask the
person to run `!git worktree unlock <path>` from inside the repository. On a machine
where that policy is not live yet, the remove fails with `Operation not
permitted`: retry that one command with the sandbox off, which asks for
approval, rather than leaving it.

If a remove did fail halfway, the directory is gone or partial while
`git worktree list` still shows the entry. Do not recreate the folder. Check
that nothing on its branch is lost (`git log <branch> ^origin/main
--oneline`), then run `git worktree prune` outside the sandbox: it drops the
entries whose directory no longer exists. A partial directory that is still
there needs `git worktree remove --force <path>`, and only after the user
confirms, because `--force` discards whatever is left in it.

Then delete the branch itself:

```bash
git branch -d <headRefName>
```

If `git branch -d` refuses (not merged into its base by ancestry — expected
after a squash merge), don't force-delete without asking: confirm the merge
really landed via `gh pr view` above, then use `git branch -D <headRefName>`
only with the user's go-ahead.

### 5 — Prune stale remote-tracking refs

```bash
git fetch --prune
```

Cheap and safe regardless of the branch outcome above — clears the
`[deleted]` marker for this and any other already-merged branch's remote
ref.

### 6 — Work log check

If the project keeps work logs (check whether a `docs/logs/` directory or
equivalent convention exists), apply a substance test, not a commit-type
filter: skip silently for a mechanical merge with no narrative (a dependency
bump, a formatting sweep). Otherwise, ask whether one should be written now
before moving on — real-time context degrades fast once the session that did
the work is gone.

**If a log is written here, commit and land it immediately** (its own small
`docs:` commit via `writing-commits`) before moving on to any other task,
rather than leaving it as an uncommitted file. **"Commit it" does not mean
commit directly to `main`** when the project requires a PR for every change to
`main`: in that case branch first, in a worktree off `origin/main` (`EnterWorktree`, or `git worktree add ../<repo>.wt/<branch> -b <branch> origin/main`), commit
there, push, and open a PR, even for a trivial docs-only change. Only if the
project allows direct pushes to `main` is the PR step skipped.

### 7 — Orphaned journal sweep

Check the scratchpad directory for any writer-spoke dispatch journal older
than the current task that has no corresponding open work — ask before
deleting, since a file from a different, still-in-progress task can look
identical to a genuine orphan.

### 8 — Report

One-line summary: worktree removed (if any), branch deleted (or kept, with
why), refs pruned, work log present/written/skipped, journals swept/left.

## Sweep mode: every repository

Use this instead of the steps above when the request is about all the
organization's checkouts rather than one pull request ("clean up the
worktrees and branches of merged work from all organization projects"). Work
piles up across repositories when many sessions run in parallel, and a
per-repository cleanup misses most of it.

The checkouts are the folders beside this repository's main checkout (the
`.github` checkout's parent, `~/workspaces/monte3l/` on the owner's machine)
that are git repositories with a `monte3l` remote, plus their `*.wt/` and
`.claude/worktrees/` worktrees. Skip any repository the user excludes.

**1. Collect, read-only.** For each repository, fetch with `--prune`, then
list:

- each linked worktree (`git worktree list --porcelain`) with its branch,
  `git status --porcelain` and whether it is locked;
- each local branch other than `main`, with its tip (`git rev-parse
  refs/heads/<branch>`), `git log <branch> ^origin/main --oneline` (commits
  not on `main`) and its pull requests from `gh pr list --head <branch>
  --state all --json number,state,mergedAt,headRefOid` (run `gh` as its own
  Bash call);
- each remote branch, the same way, with the tip and the log of
  `refs/remotes/origin/<branch>`. Judge it on its own tip, because the local
  branch of the same name can be at another commit.

**2. Classify.** A worktree or branch is **removable** only when it has no
open pull request, the worktree has no uncommitted or untracked changes and is
not locked, and one of these holds:

- every commit is already on `origin/main` (the log above is empty);
- its tip is exactly the `headRefOid` of a merged pull request. A squash merge
  leaves commits that look unmerged by ancestry, so this match is the
  evidence: say when that is the case.

A merged pull request alone is not enough. GitHub finds it by branch name, so
it says nothing about commits added after the merge, or about new work on a
reused name, and `git branch -D` would lose both. When the tip matches no
merged `headRefOid`, keep the branch and its worktree, and report the pull
request number and the commits from the log.

Everything else is **kept** too, with the reason: open pull request, commits
not on `main`, commits that are not in the merged pull request, uncommitted
changes, locked, or no pull request at all.

**3. Show one table and ask.** Repository, item (worktree path or branch),
removable or kept, and why. Delete nothing until the user approves the list;
they may approve part of it. Deleting a remote branch is a separate yes,
because it cannot be undone from this machine and other people may use it.

**4. Remove what was approved,** per item. First read the branch's tip again:
another session may have committed since the table, so keep and report a branch
whose tip moved. Then use the single-repository steps above (`git worktree
remove`, then `git branch -d`, `-D` only for a squash-merged branch whose tip
is the merged `headRefOid`), never `--force` on a worktree with changes. Each `git
worktree` command is its own call, outside the sandbox, as described there.
Then `git worktree prune` and `git fetch --prune` in each repository touched,
from inside that repository (a `cd` in its own call first, never `git -C`).

**5. Report** the counts per repository: removed, kept, and why each kept
item stayed.

## Notes

This skill is read-and-confirm heavy by design — every destructive step
(worktree unlock/removal, branch delete, journal delete) asks first rather
than assuming. A cautious, always-asks tail beats no tail at all.
