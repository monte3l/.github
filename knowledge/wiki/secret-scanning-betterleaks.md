---
reviewed: 2026-12-03
sources:
  - raw/betterleaks-readme.md
  - raw/betterleaks-v2-migration.md
  - raw/betterleaks-config.md
  - raw/betterleaks-release-workflow.md
  - raw/betterleaks-goreleaser-and-releases.md
---

# Moving secret scanning from Gitleaks to Betterleaks

**Status:** Decision · **Reviewed:** 2026-12-03

The organization moved its secret scanning from Gitleaks to Betterleaks v2 in December 2026: the [`Secret scan` check](../../blueprint/README.md#secret-scan) is required, and the Gitleaks template is gone (tracker: M3L-185). The rest of this page is the plan and the sources as read on 2026-12-03, before the move, and its unverified points were not checked again. The plan was to start only when v2.0.0 was released and at least seven days old. The README says Betterleaks is [maintained by the people who made Gitleaks](../raw/betterleaks-readme.md), but [v2 changes how a config is found and written](../raw/betterleaks-v2-migration.md). A move to v1 first would therefore mean migrating every config twice. [No Betterleaks GitHub Action from the project was found](../raw/betterleaks-goreleaser-and-releases.md) in a search on one day. The plan therefore runs a pinned release binary and checks its signature. This page records what the sources say. The steps are tracked outside this repository.

## What the sources say

| Question | Answer |
| --- | --- |
| Who maintains it | The [README](../raw/betterleaks-readme.md) says the people who made Gitleaks, including the original author |
| Which line is stable | On 2026-12-03 the newest stable release was v1.10.1 and v2 was at release candidate 16, with no v2.0.0 ([the release list](../raw/betterleaks-goreleaser-and-releases.md)) |
| Does a candidate move the stable channels | No. Candidates do not update the Docker `latest` or `v2` tags, the Homebrew cask or GitHub's latest release ([the migration guide](../raw/betterleaks-v2-migration.md)) |
| Is there an official Action | None is listed in the README's installation section, which lists package managers, a container, `go install` and a source build ([README](../raw/betterleaks-readme.md)) |
| What do releases carry | Archives for six platforms, a `checksums.txt` and a `checksums.txt.sigstore.json` ([the release list](../raw/betterleaks-goreleaser-and-releases.md)) |
| How are the checksums signed | The GoReleaser config signs `checksums.txt` with `cosign sign-blob` ([the release list](../raw/betterleaks-goreleaser-and-releases.md)), and the [release workflow](../raw/betterleaks-release-workflow.md) runs on a `v2.*` tag |

## What changes for a repository that scans with Gitleaks

| Area | v2 behaviour | Card |
| --- | --- | --- |
| Config discovery | Neither `.betterleaks.toml` nor `.gitleaks.toml` is loaded automatically. The config is named with `--config` or `BETTERLEAKS_CONFIG` | [migration guide](../raw/betterleaks-v2-migration.md) |
| Config content | Unknown TOML fields fail loading. An `allowlist` becomes a `prefilter` or `filter` expression | [migration guide](../raw/betterleaks-v2-migration.md) |
| Inheriting the defaults | `[extend]` with `useDefault = true` inherits the built-in configuration | [config reference](../raw/betterleaks-config.md) |
| Ignore files | `.gitleaksignore` is not read. `.betterleaksignore` holds SHA-256 digests of the secret. `gitleaks:allow` comments still work | [migration guide](../raw/betterleaks-v2-migration.md) |
| Commit ranges | `--revision=A..B` replaces `--log-opts` | [migration guide](../raw/betterleaks-v2-migration.md) |
| Merge commits and messages | Merges are not diffed and messages are not scanned unless `--include=merges` and `--include=commit-messages` are given | [migration guide](../raw/betterleaks-v2-migration.md) |
| Reports | SARIF and baselines are removed, and JSON has a new envelope | [migration guide](../raw/betterleaks-v2-migration.md) |
| Exit code | A scan exits 1 on findings by default | [migration guide](../raw/betterleaks-v2-migration.md) |

The standard that reads the result (the required check, the config starter, the pinned version) is in the [blueprint](../../blueprint/README.md). This page does not copy it.

## What is unverified

- **That Gitleaks is in maintenance mode.** A web search summary said its maintainer calls it feature complete, with security patches only. No Gitleaks page was read, so no card supports it, and the plan does not rest on it.
- **That the signature verifies.** The release list card shows a signature bundle and the signing command, but no bundle was downloaded or checked, so the certificate identity to require is not known yet.
- **That the starter config loads under v2.** The `[extend]` rules are read from the documentation only, and no v2 binary was run against it.
- **That a v1 allowlist translates cleanly.** The guide gives the rule for it, and none of our configs was translated.
- **The v2.0.0 date.** Candidates arrive several times a week and the contract may still move before it.

## Related

- [Pinned tools and upstream policies](pin-and-policy-freshness.md): the hand pins, which now include the Betterleaks version.
- [Keeping copied workflows current](template-sync-options.md): how stale workflow copies are found and refreshed, the scanner template included.
