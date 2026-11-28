# Customization report

Run by `/customize` on 2026-11-28, adopt mode, against m3l-groundwork 1.6.1 (inventory schema 6). This is the third run: the earlier ones were on 2026-10-20 (1.0.5) and 2026-10-22 (1.1.0). Earlier reports are in git history.

## Summary

| Item | Result |
| --- | --- |
| Interview | cli, Node, tests stay a hard gate inside `verify`, standard CI, agents kept: `Explore` (new). All confirmed; none dismissed |
| What the deep read found | Still not a TypeScript project, so the 52 toolchain files stay out. The repo now has tests (1,025) and 23 workflows. Its three hooks and `settings.json` are a superset of the upstream copies. The open items of the 2026-10-22 report were still true |
| Round 1 | `Explore` agent added and put under the read-only Bash guard; `github` and `statusline` packs updated; `/customize` replaced with 1.6.1; small merges and fixes (below). No plugin newly enabled |
| Round 2 | `harness-guidance` sweep: three hook-behaviour findings applied on your say-so, wording fixed in `Explore.md` and `CLAUDE.md`, tracker refreshed. `typescript-guidance` skipped (not installed, no TypeScript domain) |
| Grade | Staged `check-harness.mjs`: 88 wiring checks pass, rubric 100% over 49 checks, `claude plugin validate` clean. `node --test "tests/*.test.mjs"`: 1,025 pass. Docs-kit `--check` passes |
| Tracker | `docs/research/harness-refresh.md`: `last-verified=2026-11-28`, `claude-code-version=2.1.332` |

## Conflicts resolved

17 conflicts, 3 already identical.

| Resolution | Files |
| --- | --- |
| Kept as they were | `guard-git-push-signed.mjs`, `guard-protected-paths.mjs`, `guard-secret-writes.mjs` (this repo's copies do more than upstream: Bash mode, notebook paths, worktree-safe path lookup), the skills `creating-prs`, `finishing-work`, `harness-guidance` and `triaging-ci`, `.github/dependabot.yml` (has a cooldown and the template and deploy-tool entries), `.github/dependency-review-config.yml`, `.github/workflows/dependency-review.yml`, `.node-version` (24), `README.md` |
| Merged | `.claude/settings.json`, `.claude/skills/writing-commits/SKILL.md`, `.gitignore`, `CLAUDE.md`, the tracker |

## Round 1 changes

- **`Explore` agent** (`.claude/agents/Explore.md`, tailored): `claude-haiku-5-5`, read-only tools, no `Agent`. Its Bash goes through `guard-readonly-agent-bash.mjs` (`READONLY_AGENTS` now lists it), with a case in `tests/harness-guard-bash.test.mjs`.
- **`settings.json`:** `permissions.deny` gains `Read(**/credentials.json)`, `Read(**/secrets.yaml)`, `Edit(**/.git/**)`. `env.GROUNDWORK_STATUSLINE_THEME` is `m3l-design`. The `subagentStatusLine` key and `subagent-statusline.mjs` are gone.
- **`statusline` pack:** `statusline.mjs` and `statusline-layout.mjs` replaced with the 1.6.1 files (palette themes); `.claude/skills/subagent-rows/` added (a skills-directory mod that formats subagent rows).
- **`github` pack:** `reviewing-dependabot-prs`, `triaging-scan-alerts` and `watching-pr-checks` now declare `disallowed-tools: Write, Edit, NotebookEdit` (and `allowed-tools` on two).
- **`.claude/skills/customize/`:** the 1.6.1 copy (adds `update` and `add-pack`).
- **`writing-commits`:** a note to use `git merge --signoff` and `git revert --signoff`, made through `/skill-creator`.
- **Other:** `.gitignore` gains `.env`, `.env.local`, `.env.*.local`, `.DS_Store`; `gitleaks.yml` sets `GITLEAKS_CONFIG: .gitleaks.toml` as its template does; `template-invariants-reviewer` rule 4 names `DCO sign-off` and `Commit lint` (`CodeQL` comes from GitHub's default setup); `CLAUDE.md` says `sync-design.sh` lives in the `m3l-design` checkout and its harness table lists `Explore`, `subagent-rows` and the theme setting.

## Round 2 findings

Applied (each hook-behaviour finding was asked first):

- The `"if": "Bash(git *)"` and `"if": "Bash(gh *)"` pre-filters on `guard-shared-checkout.mjs` and `guard-public-issues.mjs` are removed. The permissions page says `env` is not a stripped wrapper, so `env git ...`, `/usr/bin/git ...` and `bash -c 'git ...'` skipped both guards, which read those forms themselves. This settles the 2026-11-20 "not verified" notes.
- The SessionStart matcher gains `clear|fork`.
- `Agent(fork)` is denied. Forks skip tool filters and the docs do not say what `agent_type` their hooks carry, so the read-only guard cannot be assumed to cover them. This turns forks off in this repository.
- `Explore.md` no longer says it skips `CLAUDE.md` and git status (only the built-in is documented to, not an override), and no longer attributes the 8,000-character band to Anthropic. `CLAUDE.md` no longer calls `subagentStatusLine` deprecated.

Where the findings disagreed with what Rounds 0 and 1 shipped:

- The 1.6.1 `statusline` pack and my own first wording called `subagentStatusLine` deprecated. The settings reference and `/statusline` now simply do not mention it, so "deprecated" was an inference.
- The tracker's open "NotebookEdit `notebook_path` unverified" note is resolved: the permissions page names it, and all five Write/Edit guards already read it. The deferred row was stale.
- The deferred `onFailure: "block"` row was stale: the six Bash guards and three of the Write/Edit guards already have it.
- Last run's hook count (33) is now 34 (`PreSkillShellCommand`). `claude-opus-4-5-20251101` is deprecated and retires 2027-01-22; `claude-sonnet-4-5-20250929` retires 2026-11-30. No repo file pins either.

Deferred (recorded in the tracker): `omitClaudeMd: true` on `Explore`, `Edit` counterparts of the `Read` denies (they would only add NotebookEdit coverage), `"engines"` in the `subagent-rows` manifest (a verbatim pack file, syntax unverified), a `PreSkillShellCommand` hook, the sandbox, and the items already deferred before.

Coverage gaps: the changelog was read for 2.1.319 to 2.1.332 only; 2.1.309 to 2.1.318 were not readable. The middle of the hooks page came back truncated (exit-127 wording unseen). Description lengths and `/doctor prompt-audit` were not run.

## Packs

| Pack | Result |
| --- | --- |
| `github` | Updated to the 1.6.1 skill files |
| `statusline` | Updated; `subagent-rows` mod added; theme set to `m3l-design` |
| `harness-extras`, `claude-github`, `supply-chain`, `quality`, `worktrees` | Declined again. `guard-shell-portability.mjs` from `harness-extras` is already installed and identical; `supply-chain`'s workflows already exist here |
| `frontend`, `service` | Not offered as a fit: this repo builds no UI and serves no API |
| `licensing`, `publishing` | Fresh-only; not installed |

## Needs a human read

- `.claude/agents/Explore.md`: tailored by hand from the baseline. Check the description and the wording about what it does not see.
- `.claude/skills/subagent-rows/`, `statusline.mjs`, `statusline-layout.mjs`, the three `github` pack skills and `.claude/skills/customize/`: verbatim pack or skill copies, not edited. `statusline.mjs` was not read for Sonnet 5.5 cache-read pricing.
- **The `Explore` guard and the `if` removal only act after this merges.** Hook commands start from `$CLAUDE_PROJECT_DIR`, the main checkout, so a session in the main checkout runs the old scripts until then. Tests exercise the new ones.
- Mechanically retargeted files: none. Retargeted gates not exercised: none.
- `subagent-rows` needs Claude Code 2.1.326 or later (you have 2.1.332) and a trusted folder. An org's managed `allowManagedModsOnly` would stop it loading and the rows would fall back to the default look. The mod's own code can read and write files without going through permission rules.

## Assumed, not answered

None. Every interview question was answered.

## Skipped

`typescript-guidance` is not installed and this repo has no TypeScript domain, so its sweep did not run. `harness-extras`'s `guard-readonly-bash` was never in scope: that pack was declined (this repo's own `guard-readonly-agent-bash.mjs` does the job).

## Plugins

| Plugin | State |
| --- | --- |
| `context7`, `skill-creator`, `github`, `claude-md-management`, `security-guidance`, `claude-security` (all `@claude-plugins-official`) | Already enabled, unchanged |
| `typescript-lsp`, `agent-sdk-dev`, `mcp-server-dev`, `claude-code-setup` | Offered and declined |

No new plugin was enabled, so there is no new install command. Collaborators still run, once each:

```bash
for p in context7 skill-creator github claude-md-management security-guidance claude-security; do
  claude plugin install "$p@claude-plugins-official" --scope project
done
```

`claude-security` needs Python 3.9+ on `PATH`.

## Follow-ups

- **Dependabot:** the `npm` grouping block is an option for CI depth thorough only, and this repo has no root `package.json`. Nothing added.
- **Status line theme:** `env.GROUNDWORK_STATUSLINE_THEME` waits for workspace trust, and the script should show default colors without it.
- **Notifications:** Claude Code sends a desktop notification by itself only in Ghostty, Kitty and iTerm2. In another terminal, set `"preferredNotifChannel": "terminal_bell"` in `~/.claude/settings.json`, or add a `Notification` hook.
- **Fewer permission prompts:** after a few sessions, run `/fewer-permission-prompts`.
- **Optional checks:** `/doctor prompt-audit` and `/skill-doctor` were not run.

## Before you commit

- Branch `worktree-customize-groundwork-1.6.1`, nothing staged or committed. Two uncommitted changes in the main checkout are not part of this run and were left alone: `.claude/settings.json` (two `@monte3l` plugins enabled, keys reordered) and the CLI's rewrite of `.groundwork/adoption-report.md`. Merge your `settings.json` edit with this one by hand: this branch also changes `permissions.deny`, `env`, the hook entries and `subagentStatusLine`.
- `.gitignore` already tracks only the two reports and ignores the rest of `.groundwork/`, so no change was needed there. A teammate's clone holds the two reports but no inventory.
- Commits need `git commit -s` and a signature. Suggested split: `chore(claude)` for the harness and packs, `fix` for `gitleaks.yml`, `docs` for `CLAUDE.md` and the tracker.
