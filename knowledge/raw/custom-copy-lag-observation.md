---
url: https://github.com/monte3l/.github/blob/main/bin/lib/template-sync.mjs
accessed: 2026-12-13
---

# How many custom copies lag their template

**Source:** https://github.com/monte3l/.github/blob/main/bin/lib/template-sync.mjs · **Kind:** observation · **Accessed:** 2026-12-13

## What it says

- Measured on 2026-12-13 across the eight consumer repositories, with the tool's `lags` rule: a custom copy's base is the template version it shares the most behaviour lines with (newest on a tie), and it lags when that base is older and the copy lacks a line the template gained since, or keeps one the template dropped.
- 35 copies were custom: 20 of managed templates and starters, 15 of the unmanaged `release` and `verify`.
- 7 of them lag: 1 managed (a `workflow-lint` copy that kept older actionlint and zizmor versions) and 6 unmanaged (`release` copies that lack the template's later `if:` guard on the publish job, which skips it when an earlier job failed or the run was cancelled).
- The other 28 have the current version as their base: their difference is the repository's own change, not a missed template change.
- I read the lines each lagging copy lacked and kept, and all seven are real template changes the copy does not have. None was a person's deliberate choice that I could see.

## Caveats

- One measurement, by the tool itself, at one moment.
- The base is a best guess. A heavily changed copy could share more lines with the current version than with the one it was made from, and then it would not be called lagging. No case of that was found, and none was looked for beyond the 28 copies above.
- A person may keep an old line on purpose. The rule cannot tell, which is why a lagging copy is only ever counted, never refreshed.
