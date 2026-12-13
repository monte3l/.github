---
url: https://github.com/ossf/scorecard/releases
accessed: 2026-12-13
---

# OpenSSF Scorecard releases

**Source:** https://github.com/ossf/scorecard/releases · **Kind:** primary · **Accessed:** 2026-12-13

## What it says

- The repository publishes tagged releases. On 2026-12-13 the newest was `v5.7.0`, published 2026-11-19, after `v5.6.0` (2026-10-12) and `v5.5.0` (2026-04-23) (GitHub API, read by Claude).
- The `v5.7.0` notes have a section "Score changes", one heading per check. Under Pinned-Dependencies, actions pinned to a tag of a GitHub immutable release count as pinned (#5248). Under Signed-Releases, a GitHub immutable release counts as signed (#5002). Other entries change Branch-Protection (a merge queue required by a ruleset), Code-Review, Dangerous-Workflow, Maintained and Vulnerabilities.
- None of those entries renames a check or changes its risk level. The check list in `docs/checks/internal/checks.yaml` gave the same names and risk levels before and after (the watcher's check fingerprint was unchanged on 2026-12-13, checked by Claude).
- `ossf/scorecard-action` `v2.6.0`, published 2026-11-19, requires `github.com/ossf/scorecard/v5 v5.7.0` in its `go.mod` (read by Claude at the tag), so a repository on that action already scores with `v5.7.0`.

## Quotes

- "Actions pinned to a tag of a GitHub immutable release count as pinned. Scores can go up."

## Caveats

- Commits to `checks.yaml` use gitmoji: behaviour changes carry `:sparkles:` or `:bug:`, and documentation `:book:` or `:seedling:`. That was read from the commit list and is a convention, not a rule the project states.
- Not every release has a "Score changes" section. Only the `v5.7.0` notes were read in full.
- Releases come every one to seven months, so a watcher on the newest release reacts rarely.
