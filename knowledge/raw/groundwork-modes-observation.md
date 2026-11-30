---
url: https://github.com/monte3l/m3l-groundwork
accessed: 2026-11-30
---

# How m3l-groundwork treats a folder: fresh, adopt and update

**Source:** https://github.com/monte3l/m3l-groundwork, local checkout at commit `15c78ad`, committed 2026-11-29 · **Kind:** observation · **Accessed:** 2026-11-30

## What it says

Read by an exploration agent and then checked by hand for the three points the scaffolding decision rests on.

- **The mode is chosen from the folder.** `packages/cli/src/mode.ts` treats a target as an existing project if it has a `package.json`, a `.git` entry or a top-level `.ts`, `.tsx` or `.js` file. An empty or missing folder is fresh. `--fresh` and `--adopt` force a mode.
- **Fresh mode refuses a folder that is not empty** without `--force` (`packages/cli/src/main.ts`, around lines 440 to 450). Any entry counts, including a stray `README.md`.
- **Adopt mode surveys and never overwrites a project file.** It reads `README.md`, `CONTRIBUTING.md`, `CLAUDE.md` headings, the `.claude/` tree and the outline of decision folders, and it stages baseline files under `.groundwork/`. It does not read `ROADMAP.md`, `design/` or `knowledge/`. The `/customize` skill then resolves differences file by file.
- **Updates accept an adopted project.** `assertUpdatableOrigin` in `packages/cli/src/update-common.ts` returns for `adopted` and `bootstrapped`, and the lock schema has an `adopt` origin. Adopt mode itself does not write the lock or the base snapshot that fresh mode writes. The update classifier turns changes to files an adopted project owns into `review` entries instead of applying them (`update-classify.ts`).
- The published package was 1.6.1 on the date above. A doc in that repository still says `/customize update` is only planned, which its own changelog contradicts.

## Caveats

- A reading of source code at one commit, not of documentation. It does not show how an adopt run behaves on a repository with this org's files in it: nobody has run one. That is unverified.
- The survey's treatment of `.claude/CLAUDE.md` rather than a root `CLAUDE.md` was not run. The survey reads the whole `.claude/` tree, which is the reason to expect it is seen.
