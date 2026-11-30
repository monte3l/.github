---
url: https://github.com/monte3l/.github/actions/workflows/dependency-review.yml
accessed: 2026-11-30
---

# The dependency-review config file in real runs

**Source:** https://github.com/monte3l/.github/actions/workflows/dependency-review.yml · **Kind:** observation · **Accessed:** 2026-11-30

## What it says

Measured on 2026-11-30 with `gh api` (the workflow and the config file of each repository) and `gh run list --workflow dependency-review.yml`. The earlier card, [dependency-review-config-file.md](dependency-review-config-file.md), read the action's source and ran nothing.

- Seven organization repositories, this one included, run `workflow-templates/dependency-review.yml` with `config-file: ./.github/dependency-review-config.yml`.
- All seven keep that file with the key in hyphen form, `allow-dependencies-licenses`, and a non-empty list of package URLs. The file sets nothing else.
- The five most recent runs of the workflow in each of the seven repositories, all `pull_request`, concluded `success`.
- So a hyphenated, non-empty list in a file read through `config-file` works in practice, as the source reading predicted.

## Caveats

- The checks that need the action to fail were not run. No repository holds a missing file, an empty list (`[]`, which the starter holds) or a file with no key, so those cases are still known only from the source read at `a1d282b`.
- A success shows the file was read and parsed. It does not show that every listed package was matched, and a run that never meets a license problem would succeed with any list.
- The run history covers about the last five pull requests per repository, which are from 2026-11-27 to 2026-11-30.
