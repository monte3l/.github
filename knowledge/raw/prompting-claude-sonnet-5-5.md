---
url: https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-5
accessed: 2026-12-15
---

# Prompting Claude Sonnet 5.5

**Source:** https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-5 · **Kind:** vendor · **Accessed:** 2026-12-15

## What it says

- Sonnet 5 prompts should work without changes. For the hardest long-horizon work, an Opus model is the better choice.
- **Effort.** Levels are recalibrated from Sonnet 5. Start at `high`, the API default, or at `medium` for well-specified agentic coding.
- **Initiative.** At `low` and `medium` effort it sometimes checks in before a coding task is done. At higher effort, or on an open-ended request, it can do more than was asked.
- **Verification.** It generally checks its work on coding tasks. At `low` effort it sometimes reports a change as done without a check that exercises it. The guide gives a paragraph that asks for a real check: the tests, the type checker, the build or the changed command.
- Asking it in the system prompt to think less does not reliably reduce its thinking. Lower the effort.
- `between_tools` is its lowest thinking setting.

## Caveats

- Read in full on 2026-12-15, as the Markdown version of the page. Vendor documentation of a product that changes.
- The guide is written for system prompts of applications. It does not mention CLAUDE.md.
- Results of Anthropic's own testing are its claims. Nothing was measured here.

**Re-read:** 2026-12-29 — read in full. Nothing recorded above changed.
