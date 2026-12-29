---
url: https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-5
accessed: 2026-12-15
---

# Prompting Claude Opus 5.5

**Source:** https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-5 · **Kind:** vendor · **Accessed:** 2026-12-15

## What it says

- Opus 5 prompts should work without changes, and the patterns in the Opus 5 guide remain a reasonable starting point.
- **Effort.** Start at `medium`, the default. At that level it matched or beat Opus 5 at `high` on coding and knowledge work. Keep `xhigh` and `max` for work with a measured gain.
- Thinking is always on, and effort is the main control for how much the model thinks.
- The model is strongest on multistep work in a real repository.
- **Unattended runs.** On long tasks, some progress updates end the turn with text, which stops an unattended loop. The guide gives a paragraph for such runs and says to leave it out of applications where a person is there to answer.
- **Thinking lines in chat.** Anthropic removed a line that told the model to think carefully from a chat product. Replies started sooner, with no clear decline in quality.
- **Loose tasks.** It tends to get to work quickly, so on a loosely specified task it helps to say which sources to look through first.
- **Frontend.** A general line such as "avoid a generic AI look" mostly swaps one default style for another. Name the patterns to avoid.
- **Refusals.** Finding vulnerabilities in source code is allowed, and high-risk dual-use cybersecurity work is not.

## Caveats

- Read in full on 2026-12-15, as the Markdown version of the page. Vendor documentation of a product that changes.
- The guide is written for system prompts of applications. It does not mention CLAUDE.md.
- Results of Anthropic's own testing are its claims. Nothing was measured here.

**Re-read:** 2026-12-29 — read in full. Nothing recorded above changed.
