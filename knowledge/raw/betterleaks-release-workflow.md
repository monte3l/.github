---
url: https://github.com/betterleaks/betterleaks/blob/main/.github/workflows/release.yml
accessed: 2026-12-03
---

# Betterleaks: release workflow

**Source:** https://github.com/betterleaks/betterleaks/blob/main/.github/workflows/release.yml · **Kind:** primary · **Accessed:** 2026-12-03

## What it says

- The workflow runs on a push of a tag that matches `v2.*`, with `permissions: {}` at the top.
- The `release` job has `id-token: write`, installs cosign `v3.0.6` and runs GoReleaser with `release --clean`. That job builds the release archives and checksums. The signing of those checksums is configured in `.goreleaser.yml` (see the other card).
- A later job signs the npm package checksums as `SHA256SUMS` with `cosign sign-blob`. That signing is for the npm packages, and is not the signing of the binary archives.
- The actions used are pinned by commit SHA with a version comment, and checkout uses `persist-credentials: false`.

## Caveats

- Read on 2026-12-03 from the `main` branch. A workflow on `main` is not proof of what ran for a past tag.
- The tag filter `v2.*` means this file does not describe how a `v1.x` release was built. The v1.10.1 release has a `checksums.txt.sigstore.json` asset all the same, and how that was produced was not read.
- The certificate identity that the keyless signature carries was not inspected. It was not verified against a downloaded bundle.
