---
url: https://github.com/betterleaks/betterleaks/blob/main/docs/v2_migration.md
accessed: 2026-12-03
---

# Betterleaks: migrating to v2

**Source:** https://github.com/betterleaks/betterleaks/blob/main/docs/v2_migration.md · **Kind:** primary · **Accessed:** 2026-12-03

## What it says

- The guide covers migration from v1.8.1 to v2. Earlier v1 releases may need more changes.
- **Release candidates.** They are tagged `v2.0.0-rc.N`. They do not update the Docker `latest` or `v2` tags, the Homebrew cask or GitHub's latest release. Go's `@latest` selects the newest candidate until v2.0.0 exists.
- **Config selection is explicit.** The order is `--config`, then `BETTERLEAKS_CONFIG` (a path), then `BETTERLEAKS_CONFIG_TOML` (inline), then the embedded defaults. Neither `.betterleaks.toml` nor `.gitleaks.toml` is loaded automatically from the target or the working directory. `GITLEAKS_CONFIG` and `GITLEAKS_CONFIG_TOML` are to be renamed.
- **Legacy fields are rejected.** Unknown TOML fields fail loading. A global or rule `allowlist` becomes a `prefilter` or `filter` expression, and a filter that returns true discards the input. `secretGroup` becomes `valueGroup`. A Gitleaks `minVersion` now means a Betterleaks version.
- **Inherited rules are replaced, not merged.** A child rule with the same ID replaces the whole rule. Global `prefilter` and `filter` expressions stay additive.
- **Ignore files.** `.betterleaksignore` entries are bare SHA-256 digests of the exact secret bytes. Legacy location fingerprints and `.gitleaksignore` discovery are not supported. `betterleaks:allow` and `gitleaks:allow` comments still work by default.
- **Commands.** `detect --source PATH` becomes `git PATH`, `detect --no-git` becomes `fs PATH`, and `--report-path` becomes `--output`. A commit range uses `--revision=A..B`. `--log-opts`, `--staged` and `--pre-receive` are removed, and Betterleaks no longer runs `git`.
- **Scan coverage.** Merge commits are no longer diffed by default (`--include=merges` restores it). `--include=commit-messages` adds commit messages. Remote Git scans fetch only branches, tags and notes unless `--clone-all-refs` is given. Files are no longer skipped solely by MIME type, so a filesystem scan can find more than v1.
- **Reports.** JSON is an object with `schema_version`, `findings` and `scan`. The CSV, JUnit, SARIF and template reporters and baselines (`--baseline-path`) are removed, with no automatic baseline conversion.
- **Exit code.** A scan exits 1 on findings by default, and `--exit-code` changes it.
- **Provider requests are opt-in** through `--validate` and `--analyze`. `betterleaks config check --config FILE` compiles the rules without provider requests.

## Quotes

- "Neither `.betterleaks.toml` nor `.gitleaks.toml` is automatically loaded from a target or the working directory."

## Caveats

- Read in full on 2026-12-03, from the `main` branch, while the newest release was `v2.0.0-rc.16`. The guide describes the contract of the candidates and may change before v2.0.0. This card is a reading of one day.
- The guide was not run. Nothing here shows that a particular existing config translates cleanly.
