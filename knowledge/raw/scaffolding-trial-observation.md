---
url: https://github.com/monte3l/.github/pull/213
accessed: 2026-11-30
---

# One real run of the local-folder scaffolding flow

**Source:** a run of `bin/new-repo.sh` from the branch of pull request 213, on 2026-11-30, against GitHub, on a throwaway private repository that was deleted afterwards · **Kind:** observation · **Accessed:** 2026-11-30

## What it says

Run by hand with `--kind simple --private`, in the order prepare, write the documents, apply. The organization is on the Free plan. Read from the script's output and from the GitHub API afterwards.

- **The folder became the checkout.** After `--apply` it was a git repository on `main`, tracking `origin/main`, with one signed and signed-off commit. No clone was needed.
- **The documents were in the first push.** The design document, the `.claude/` files and the knowledge skeleton were on the remote, and the design document held the text written before the repository existed (57 files in the tree).
- **Secrets were shared in time.** The Gitleaks run on the first push succeeded, as did DCO, Commit lint, Workflow lint and REUSE. The `verify` run failed, which is its placeholder step working as designed.
- **The final baseline check had two drift lines.** One was `SECURITY.md` still holding six unfilled prompts, which led to gating it. The other was the release workflow pin predating a later change to the shared release workflows, which comes from the template on the default branch and not from this flow.
- On the Free plan the ruleset, fork-PR approval, private vulnerability reporting, Scorecard, REUSE API and Best Practices items printed SKIP for a private repository.

## Caveats

- One run, private, with kind `simple`, without `--docs` or `--claude`. A public repository, where the ruleset applies, was not tried.
- The repository was created and deleted for the test. It is not named here on purpose: it is not a project.
- Nothing was run after the first push, so the adopt-mode bootstrap on this layout is untested.
