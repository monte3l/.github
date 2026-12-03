---
url: https://github.com/betterleaks/betterleaks
accessed: 2026-12-03
---

# Betterleaks: README

**Source:** https://github.com/betterleaks/betterleaks · **Kind:** primary · **Accessed:** 2026-12-03

## What it says

- Betterleaks is a secrets scanner. The README says it is maintained by the people who made Gitleaks, including the original author. The repository is MIT licensed (GitHub API, read the same day).
- The `main` branch is for v2 development. Maintenance of v1 and its documentation live on the `v1.x` branch.
- Until the first stable v2 release, package managers and the Docker `latest` tag may still provide v1. v2 can be tried through the release candidate instructions in the migration guide.
- Installation routes listed: Homebrew formula and cask, a Fedora package, the container `ghcr.io/betterleaks/betterleaks:v2`, `go install` of the `/v2` module, and a source build. No GitHub Action is listed.
- Stable v2 releases update the Homebrew cask and the Docker `:v2` and `:latest` tags. v1 stays available as the cask `betterleaks@1` (command `betterleaks-v1`) and the Docker `:v1` tag.
- Scans make no credential provider requests by default.

## Caveats

- Read directly: lines 1 to 12 (introduction) and 33 to 70 (installation). The rest was read only as keyword hits (installation, action, docker, config, allow, SARIF), so a statement elsewhere in the README may be missing here. The benchmark numbers (30 times the filesystem throughput of Gitleaks) are the project's own measurement on one machine, and were not reproduced here.
- The README's wording on the repository is a statement by the project. Whether Gitleaks itself is in maintenance mode was not read from a Gitleaks page, so this card does not support it.
