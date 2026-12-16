---
url: https://docs.github.com/en/rest/releases/releases
accessed: 2026-12-16
---

# The release App's permissions, and what a release needs

**Source:** https://docs.github.com/en/rest/releases/releases · **Kind:** observation · **Accessed:** 2026-12-16

## What it says

- Creating or updating a release needs the Workflows repository permission (write) when the target commit's files under `.github/workflows/` differ from the default branch. An App installation token can have it, and `GITHUB_TOKEN` cannot. Without it the answer is a 404, or a 403 on some paths.
- Observed on 2026-12-16 in the organization's installation list: the release App holds contents, pull requests and workflows write, and metadata read. This replaces the observation of 2026-11-19 in `github-app-permissions.md`, when it had no workflows permission.

## Caveats

- The page was read by a research agent, which quoted the passages on the permission. The installation list was read directly.
- The page on Git references names no such permission for creating a tag.
