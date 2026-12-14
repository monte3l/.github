---
paths:
  - ".claude/**"
  - ".groundwork/**"
---

# Claude Code harness (`.claude/`)

> Moved from `CLAUDE.md` so the per-file list loads only when you work on the harness.

What `.claude/` wires up here. Hooks block by exiting 2; a hook script that cannot start never blocks, except the ones marked `onFailure: block` in `.claude/settings.json`.

| File | What it does |
| --- | --- |
| `.claude/hooks/require-signoff.sh` | Blocks `git commit` without `-s` (the DCO check and the signed-commits ruleset need both) |
| `.claude/hooks/guard-git-push-signed.mjs` | Blocks `git push` when an outgoing commit is unsigned, if `commit.gpgsign` is on |
| `.claude/hooks/guard-double-background.mjs` | Blocks a Bash call that backgrounds a command twice (`run_in_background` plus `&`/`nohup`) |
| `.claude/hooks/guard-shell-portability.mjs` | Blocks a Bash call that is certain to fail here: under zsh an unquoted `--flag=*.ext`, a `?name=` URL, an unsplit multi-word `$var` or a path glob that matches nothing; on macOS `sed -i SCRIPT`, `cat -A`, `head -n 0`, and `gh` or `git push|fetch|pull` in a call the sandbox exclusions do not cover whole (beside another command, or with a `cd`, redirect, substitution or subshell), or a script that runs them itself: all stay sandboxed and fail there |
| `.claude/hooks/guard-protected-paths.mjs` | Blocks edits to `design/source/**`, `design/tokens.css`, `design/SHA256SUMS` and `_site/`: re-sync the design copy with `sync-design.sh` instead. It finds the repository from the file's own location, so it also works in a worktree |
| `.claude/hooks/guard-shared-checkout.mjs` | Blocks edits, `git commit` and new branches in a repository's main checkout: work happens in a worktree off `origin/main` (`EnterWorktree`, or `bin/wt.sh REPO BRANCH` for a sibling repository). `git pull` stays allowed |
| `.claude/hooks/guard-cross-worktree.mjs` | Asks before editing a file another worktree of the repository has modified and not committed |
| `.claude/hooks/session-orientation.mjs` | On start, resume and compaction: prints the worktree, branch, ahead/behind `origin/main`, the other worktrees and their open PRs |
| `.claude/hooks/write-compact-handoff.mjs`, `.claude/hooks/reinject-compact-handoff.mjs` | From groundwork's `harness-extras` pack, verbatim. Before a compaction, writes the branch, last commit and uncommitted files to `tmp/compact-handoff-<session_id>.json` (gitignored); after it, or on resume or start, reads that file back into the session. Advisory: they never block |
| `.claude/hooks/verify-on-stop.mjs` | At the end of a turn with uncommitted changes under coupled paths, runs `bin/check.mjs` and the mapped `tests/` files; exit 2 sends the failure back |
| `.claude/hooks/guard-review-dates.mjs` | Asks before a change whose only effect is to move a review marker (`reviewed:` frontmatter, `**Reviewed:**`, or an entry's `reviewed` in `blueprint/upstream.json`): a report is not cleared by bumping a date |
| `.claude/hooks/guard-secret-writes.mjs` | Blocks writing `.env*` files and literal tokens or keys; `${{ secrets.X }}` references are fine. On Bash it is a best-effort text check that fails closed; its limits are in the hook's header comment |
| `.claude/hooks/guard-readonly-agent-bash.mjs` | Best effort, asks by default. Limits the agents in its `READONLY_AGENTS` (`template-invariants-reviewer` and `Explore`) to a short list of read-only commands; the list is in the hook's header comment. Other agents and the main session pass untouched |
| `.claude/hooks/verify-edit.sh` | After an edit, runs the matching `verify.yml` check (`jq`, `bash -n` + shellcheck, actionlint) when the tool is installed, and checks a `ROADMAP.md` against the tracking policy (`bin/lib/roadmap.mjs`; the starter in `blueprint/files/` is exempt) |
| `.claude/hooks/guard-public-issues.mjs` | Before `gh issue\|pr create\|comment\|edit`: denies a per-repository `DRIFT` line, or a line saying a copy is N versions behind its starter or template, in `monte3l/.github` (public: counts only), and asks on vulnerability wording (a suspected vulnerability goes to a private report, never an issue) |
| `.claude/hooks/statusline.mjs` | The status line, with `.claude/hooks/statusline-layout.mjs` for layout and palettes. `GROUNDWORK_STATUSLINE_THEME=m3l-design` in the `env` block of `.claude/settings.json` selects the m3l-design colors |
| `.claude/skills/subagent-rows/` | The `subagent-rows` mod (from the `statusline` pack) that formats subagent rows and replaces the `subagentStatusLine` key (no longer in Anthropic's settings reference). Needs Claude Code 2.1.326 or later and a trusted folder; an org's managed `allowManagedModsOnly` makes Claude Code refuse it, and the rows then fall back to the default look |
| `.claude/agents/template-invariants-reviewer.md` | Read-only reviewer for the cross-file rules no linter checks; run it before a PR touching templates, blueprint, design or workflows |
| `.claude/agents/Explore.md` | Read-only search agent (`claude-haiku-5-5`) that overrides Claude Code's built-in Explore here. Its Bash is judged by `.claude/hooks/guard-readonly-agent-bash.mjs`. For a cross-file rule check use the reviewer above, not this agent |
| `.claude/skills/org-drift/SKILL.md` | Reports drift between an org repo and the blueprint |
| `.claude/skills/triaging-tracker/SKILL.md` | Keeps the private Jira tracker in step with the public documents. Intake: an `accepted` GitHub issue or an Ideas Discussion becomes a Jira item and only its key is commented back. Sync: `bin/tracker-entries.mjs` lists every unverified claim, revisit date, accepted limit, known issue and roadmap entry, the skill finds those with no Jira item and, after approval, creates them and opens a pull request per repository to add the `tracker:` keys. Dry run first, owner run, nothing private goes into a public file |
| `.claude/skills/creating-projects/SKILL.md` | `/creating-projects NAME`: the scaffolding phase end to end: the registration PR, `bin/new-repo.sh --prepare` (a local folder), an interview that writes the owner's documents, `--apply`, the `sync.json` follow-up and the workspace entry. It stops before the groundwork bootstrap. Slash command only; confirms every mutating step on its own |
| `.claude/skills/knowledge/SKILL.md` | Maintains the `knowledge/` wiki: ingest a source into a card and pages, answer from the wiki, lint it, or check its claims. Read-only for everything outside `knowledge/` |
| `.claude/workflows/knowledge-claims.js` | The committed workflow behind `/knowledge claims`: a cheap verifier per claim reads only the cards it cites, a skeptic tries to refute each one that is supported or partial. Judges only, edits nothing. A saved workflow is read from `.claude/workflows/` and run by name; a change here is reviewed like code |
| `.claude/skills/writing-commits/SKILL.md` | Conventional Commits with `git commit -s` and the `Co-Authored-By` trailer |
| `.claude/skills/creating-prs/SKILL.md` | Runs the `verify.yml` commands locally, pushes and opens a PR from the template; never arms auto-merge |
| `.claude/skills/finishing-work/SKILL.md` | After a merge: pull `main`, delete merged branches, prune refs. Its sweep mode lists merged worktrees and branches across every org checkout, keeps anything unmerged, dirty or locked, and deletes only what the owner approves |
| `.claude/skills/working-tracker-items/SKILL.md` | Takes one `M3L` tracker item from reading to close-out: completeness check, change / no change / blocked, the repository's own git and PR skills, then a result comment and only the transitions the evidence supports. Only the key goes into public text. A verbatim starter (`blueprint/files/working-tracker-items.md`, listed in `sync.json` and `bootstrap.json`), so every org repository gets the same copy |
| `.claude/skills/triaging-ci/SKILL.md` | Maps a failing job to its workflow and a local reproduction |
| `.claude/skills/watching-pr-checks/SKILL.md`, `.claude/skills/reviewing-dependabot-prs/SKILL.md`, `.claude/skills/triaging-scan-alerts/SKILL.md` | `gh`-based PR check watching, Dependabot batch review, code-scanning triage |
| `.claude/skills/harness-guidance/SKILL.md` | Refreshes this harness against Anthropic's guidance; its tracker is `docs/research/harness-refresh.md` |
| `.claude/skills/customize/SKILL.md` | The m3l-groundwork adoption skill; its output is `.groundwork/customization-report.md` |

`.groundwork/` holds the adoption record. Only its two reports, the lock (`groundwork.lock.json`) and the base snapshot (`base/`) are tracked (see `.gitignore`), and `bin/check.mjs` exempts both `.groundwork/` and `docs/research/` from the bold-not-italics rule. `docs/research/harness-refresh.md` stays where it is and is not part of the wiki: the `harness-guidance` and `customize` skills read and write that path.

Hook scripts read the directory from the hook input's `cwd`, never from `CLAUDE_PROJECT_DIR`: that variable stays at the folder the session started in, even after it enters a worktree. The hook commands in `.claude/settings.json` still start from it, so a hook script edited in a worktree runs from the main checkout's copy until the change is merged. `bin/wt.sh` is the helper for sibling repositories (where the managed repository-scope hook is live, edits in a sibling's worktree are refused from a session started here, tracker: M3L-335), and `.claude/settings.json` asks before outward actions (`gh workflow run`, `gh pr merge`, `gh api` writes, `gh repo create|delete`, `bin/new-repo.sh --apply`).
