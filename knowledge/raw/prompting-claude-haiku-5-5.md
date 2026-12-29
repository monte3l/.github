---
url: https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-haiku-5-5
accessed: 2026-12-15
---

# Prompting Claude Haiku 5.5

**Source:** https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-haiku-5-5 · **Kind:** vendor · **Accessed:** 2026-12-15

## What it says

- Haiku 4.5 prompts should perform well without changes, unless they ask the model to write its reasoning in the response.
- **Effort.** It is the first control for thinking, with `medium` as the default and the place to start. Thinking can be turned off at `low`, `medium` and `high` only.
- **Verification.** At `low` and `medium` effort it sometimes reports a code change as done without running a check. The guide gives a paragraph that asks for a real check: the tests, the type checker, the build or the changed command. A syntax-only check does not count, and if no real check can run the model says which one and why.
- **Early stops.** With a long coding-agent system prompt at `low` effort it sometimes stops early. With a short one it rarely does. More effort or a short paragraph reduces it.
- **Instruction following.** When it matters most, use `high` effort.
- **Refusals.** It runs safety classifiers and has no server-side fallback.

## Caveats

- Read in full on 2026-12-15, as the Markdown version of the page. Vendor documentation of a product that changes.
- The guide is written for system prompts of applications. It does not mention CLAUDE.md.
- Results of Anthropic's own testing are its claims. Nothing was measured here.

**Re-read:** 2026-12-29 — read in full. Nothing recorded above changed. The guide now names Sonnet 5.6 as the model to compare with at `xhigh` and `max` effort.
