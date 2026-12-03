---
url: https://github.com/betterleaks/betterleaks/releases
accessed: 2026-12-03
---

# Betterleaks: release list and signing configuration

**Source:** https://github.com/betterleaks/betterleaks/releases · **Kind:** observation · **Accessed:** 2026-12-03

## What it says

Observed on 2026-12-03 with `gh release list` and `gh release view`, and by reading `.goreleaser.yml` on `main`.

- The newest release marked latest was `v1.10.1`, published 2026-11-12. The newest overall was the pre-release `v2.0.0-rc.16`, published 2026-11-27, and `rc.12` to `rc.16` were published between 2026-11-24 and 2026-11-27. No `v2.0.0` existed.
- Each release, including `v1.10.1` and `v2.0.0-rc.16`, carries archives for darwin, linux and windows on arm64 and x64, a `checksums.txt` and a `checksums.txt.sigstore.json`. The Linux x64 archive is named `betterleaks_<version>_linux_x64.tar.gz`.
- `.goreleaser.yml` names the checksum file `checksums.txt` and signs it with `cosign sign-blob --bundle=<file>.sigstore.json --yes`. Container images are signed with `cosign sign` by digest.
- The repository's workflows were `native-bindings`, `npm-cli`, `npm-publish`, `python-release`, `python`, `release` and `test`.
- A search for an action turned up a third-party repository that describes itself as a Betterleaks GitHub Action, and an archived one that was absorbed elsewhere. Neither is by the Betterleaks project, and no official action was found.

## Caveats

- A snapshot of one day. The release list changes several times a week while v2 is in candidates.
- The signature was not verified, so what a keyless certificate for these assets names is unknown from this card.
- That no official action exists is the result of a search on one day, and may be wrong.
