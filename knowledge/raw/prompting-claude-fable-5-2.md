---
url: https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2
accessed: 2026-12-15
---

# Prompting Claude Fable 5.2

**Source:** https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2 · **Kind:** vendor · **Accessed:** 2026-12-15

## What it says

- **Absolute words.** The model treats an instruction that contains "never" as absolute. The guide's example is to write "ask for approval before deleting files" instead of "never delete files".
- **Caution piles up.** Cautious lines build up in memory, notes and instruction files, and the model follows them closely and asks for approval it does not need. Delete the ones whose reason no longer holds, name the steps that need no approval, and narrow stop conditions.
- **Style rules.** It follows writing rules closely, so a hard limit such as 20 words per sentence can make its prose choppy. Remove the rules you no longer need.
- **Early stops.** On long tasks it sometimes ends a turn before the work is done, more often at `low` and `medium` effort. The guide gives text for the system prompt that asks it to carry on.
- **Ownership.** With a sentence that says the model owns the codebase, it consolidated duplicated code in about 75 percent of runs, against under 10 percent without it. Output tokens rose by about 70 to 80 percent, and it made changes nobody asked for. A line that limits scope did not cancel the effect. Leave the sentence out where the user wants the code changed as little as possible.
- **Delegation.** It delegates readily in a product whose prompts invite it. Subagents can be a large part of what a session costs. If prompts, skills or agent files tell it to delegate, review those lines first.
- **Less thinking.** A line such as "answer directly without deliberating" did not stop it from thinking at `medium` and above. Lower the effort instead.
- **The Opus 5.5 lines that say to treat an answer as done** made it far less likely to point out mistakes in its earlier answers.
- **Effort.** Start at `high`. Levels rank the same way on every model, but the amount of thinking at a level can differ, so run the sweep again.
- **Refusal categories.** `cyber`, `cryptanalysis`, `bio`, `frontier_llm`, `reasoning_extraction` and `general_harms`. `reasoning_extraction` is for a request that asks the model to reproduce its internal reasoning in the response text, so remove instructions to write it out.

## Quotes

- "The model treats an instruction that contains “never” as absolute."

## Caveats

- Read in full on 2026-12-15, as the Markdown version of the page. Vendor documentation of a product that changes.
- The guide is written for system prompts of applications. It does not mention CLAUDE.md. It does name instruction files as a place where caution builds up.
- Results of Anthropic's own testing are its claims. Nothing was measured here.

**Re-read:** 2026-12-29 — read in full. What is recorded above still holds. The guide also says to rewrite absolute rules with their scope and reason, which the first reading left out.
