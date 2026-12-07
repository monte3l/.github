---
reviewed: 2026-11-30
sources:
  - raw/anthropic-claude-md-guidance.md
  - raw/github-about-readmes.md
  - raw/groundwork-modes-observation.md
  - raw/scaffolding-trial-observation.md
---

# Scaffolding a project before the groundwork bootstrap

**Status:** Decision · **Reviewed:** 2026-11-30

A new project is scaffolded in three steps, and the groundwork bootstrap comes after them: create the project folder on the local machine, let the owner write the documents in it, then make the folder the repository and apply the org baseline. The documents go in the first push because it is the only push that skips the `main` ruleset. The bootstrap that follows runs in adopt mode, because the repository is no longer empty.

## Why the documents ride the first push

- The baseline adds the `main` ruleset, which requires `verify` among its checks ([ruleset](../../blueprint/rulesets/main-branch.json)). The `verify` workflow a new repository gets fails on purpose until a real step replaces its placeholder ([template](../../workflow-templates/verify.yml)).
- So after the baseline, a pull request that adds the design document, the README or the knowledge files cannot merge, and fixing `verify` is bootstrap work. The first push is the only direct push a repository gets.
- The script therefore writes everything into a folder first and refuses to create the repository while five gated documents (README, ROADMAP, `SECURITY.md`, `docs/design.md`, `.claude/CLAUDE.md`) still hold placeholders. A real run left `SECURITY.md` with unfilled prompts, reported as baseline drift, which led to gating it ([trial](../raw/scaffolding-trial-observation.md)). The other four were gated before that run. The mechanics are in [New repository](../../blueprint/README.md#new-repository) and [Starting a new project](../../blueprint/new-project.md).

## What the documents follow

- **README.** GitHub says a README tells a reader why the project is useful, what they can do with it and how to use it, and leaves longer material to other documents ([GitHub](../raw/github-about-readmes.md)).
- **CLAUDE.md.** Anthropic advises a short file, under 200 lines, that records only what Claude cannot find by reading the repository, and puts a rule with no exceptions in a hook ([Anthropic](../raw/anthropic-claude-md-guidance.md)). The starter lives at `.claude/CLAUDE.md`, an official location, because a plugin repository must not have a `CLAUDE.md` at its root (a baseline item, see the blueprint). Its `## Commands` section is an HTML comment, which Anthropic says is stripped before injection, so it costs nothing until the bootstrap fills it.
- **Design document.** `docs/design.md` is the project brief the bootstrap and a new contributor read first. Its headings are the usual design-document ones (context, goals, non-goals, approach, open questions). No source card backs that choice: it is this organization's convention.

## Why the bootstrap is an adopt run, and what that costs

- Fresh mode refuses a folder that is not empty unless `--force` is given, and a `.git` entry makes the CLI choose adopt mode ([groundwork](../raw/groundwork-modes-observation.md)). A scaffolded repository has both, so the old `--scaffold` flag, which ran the CLI inside the script, was removed: scaffolding and bootstrapping are separate phases.
- Adopt mode surveys the repository and never overwrites a project file. It reads the README, `CONTRIBUTING.md`, the `CLAUDE.md` headings, the `.claude/` tree and the decision records, and does not read `ROADMAP.md`, `design/` or `knowledge/`.
- Adopt mode does not write the lock and base snapshot that fresh mode writes, but updates accept an adopted project. The cost is that the update classifier marks changes to files the project owns as `review` instead of applying them, so later updates need more attention.

## What is unverified

- No adopt run has been done on a repository scaffolded this way. Whether the survey finds `.claude/CLAUDE.md` and how many files `/customize` then asks about are unknown.
- Both Anthropic and GitHub pages were read through a fetch agent, not by hand, as their cards say.
- The flow ran once against GitHub, on a private repository with the Free plan and no docs site ([trial](../raw/scaffolding-trial-observation.md)). A public repository, where the ruleset applies, a docs site and the Claude workflow were only tested against stubs.

## Related

- [Keeping copied workflows current](template-sync-options.md): why a new repository starts from data, and how its copies stay current.
