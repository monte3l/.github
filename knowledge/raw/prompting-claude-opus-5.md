---
url: https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5
accessed: 2026-12-15
---

# Prompting Claude Opus 5

**Source:** https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5 · **Kind:** vendor · **Accessed:** 2026-12-15

## What it says

- Opus 5 verifies its own work without being told to. Explicit verification instructions, such as a final verification step or a subagent that verifies, cause over-verification. Removing them saves tokens with no loss in quality.
- The same holds for re-checks such as "double-check your answer".
- It can widen a task, so for a narrow one the scope should be stated.
- Its default responses are longer than those of earlier Opus models, and effort does not reliably shorten them. Ask for the length.

## Quotes

- "Claude Opus 5 verifies its own work without being told to."

## Caveats

- Read in part on 2026-12-15: the passages on verification, scope, self-correction and response length. The rest of the guide was not read.
- The guide is written for system prompts of applications. It does not mention CLAUDE.md.
- Results of Anthropic's own testing are its claims. Nothing was measured here.

**Re-read:** 2026-12-29 — read in full this time. What is recorded above still holds. Not recorded before: it delegates to subagents more readily than earlier models, and it can follow a line such as "only report high-severity issues" literally and report less.
