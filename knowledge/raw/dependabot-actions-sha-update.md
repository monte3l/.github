---
url: https://github.com/dependabot/dependabot-core/blob/main/github_actions/lib/dependabot/github_actions/update_checker.rb
accessed: 2026-12-17
---

# Dependabot GitHub Actions update checker (source)

**Source:** https://github.com/dependabot/dependabot-core/blob/main/github_actions/lib/dependabot/github_actions/update_checker.rb · **Kind:** primary · **Accessed:** 2026-12-17

## What it says

- `updated_ref` decides the new reference for a `uses:` line. A reference that looks like a version moves to the newest version tag. A reference that looks like a commit SHA moves only through `latest_commit_sha`.
- `latest_commit_sha` first asks for the latest version tag of the source repository and returns nothing when there is none. With no new reference, `updated_ref` falls through to "we can't update the ref".
- So a SHA pin to a repository that has no version tags is never moved. When the pinned SHA carries a tag, it moves to the commit of the newest tag that respects the cooldown.

## Quotes

> "Otherwise we can't update the ref"

## Caveats

- Read by Claude from the `main` branch through raw.githubusercontent.com on the access date, not from a pinned commit; the file can change. GitHub's documentation (`keeping-your-actions-up-to-date-with-dependabot`, read from the `github/docs` source the same day) says only that Dependabot keeps actions and reusable workflows up to date, and does not describe the tag condition.
- This is a reading of the code, not a run. That no pull request has ever moved a pin to `monte3l/.github`, which has no tags, agrees with it but was not counted for this card.
