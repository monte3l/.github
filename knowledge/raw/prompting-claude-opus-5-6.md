---
url: https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6
accessed: 2026-12-29
---

# Prompting Claude Opus 5.6

**Source:** https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6 · **Kind:** vendor · **Accessed:** 2026-12-29

## What it says

- Keep the prompts that run on Opus 5.5, and change them only where you see a behavior that the guide describes. For prompts written for an earlier model, read the Opus 5.5 guide first.
- **Where it applies.** The patterns are for applications that call the API directly. Claude Code builds its own requests and prompts, so its users do not need to add the guide's prompts to Claude Code itself.
- **Effort.** It is the main control for how much the model thinks. Start at `medium`, the default. A level does not give the same amount of thinking as on Opus 5.5, so test several, including `low`.
- **Caution.** In agentic tasks it can be more cautious than needed. It might pause over a minor side effect, or treat another agent's warning as a rule and leave the work unfinished. The guide gives text that says when to go on and when to ask. In testing, that text also made the model less likely to follow some system prompt and tool instructions.
- **Rules that must hold.** If an action needs approval even when the user says to go ahead, state that as a rule. A prompt is not a guarantee, so a rule that must always hold is also enforced in the application.
- **Plan.** In agentic coding it can start to call tools before it tells the user its plan. The guide's text asks for the plan in a sentence or two, then short updates.
- **Research.** With search or document tools it can read more than Opus 5.5, and sometimes more than the task needs. The guide's text for this is not recommended for coding.
- **Slow commands.** It can spend a long time on tests, builds and scripts. A reminder sent after a slow command cut average time by about 15 percent, and the same text in the system prompt by about 8 percent.
- **Writing.** It writes more concisely than Opus 5.5, and in rare cases too tersely for detailed work such as legal review. If its writing is hard to follow, remove outdated style rules, such as rules to drop grammar for brevity.
- **Limits.** It can go slightly over a word or character limit.
- **Refusals.** The categories include `bio`, `cyber`, `cryptanalysis`, `frontier_llm` and `reasoning_extraction`. A prompt that asks the model to write its reasoning in the response can be refused.

## Caveats

- Read in full on 2026-12-29, as the Markdown version of the page. Vendor documentation of a product that changes.
- The guide does not mention CLAUDE.md, and does not say whether the model verifies its own work without being told.
- Results of Anthropic's own testing are its claims. Nothing was measured here.
