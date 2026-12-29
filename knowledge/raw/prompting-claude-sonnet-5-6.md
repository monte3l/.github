---
url: https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-6
accessed: 2026-12-29
---

# Prompting Claude Sonnet 5.6

**Source:** https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-6 · **Kind:** vendor · **Accessed:** 2026-12-29

## What it says

- Run your existing prompts first, and add text from the guide only where you see the behavior it describes.
- **Effort.** Start at `medium`, the default. Sonnet 5.5 defaults to `high`, so a request that sets no level drops to `medium`. Lower levels use fewer tokens, but the model also checks its work less.
- **Cost.** It works more thoroughly than Sonnet 5.5 and can use more tokens on the same task. At default levels in Claude Code it cost around 10 percent more in Anthropic's testing.
- **Questions.** It can stop to ask more often than wanted. The guide's text tells it to finish the task, choose the sensible option and say what it chose, and to ask only before a step that is risky or hard to undo. With it the model guessed more often when it should have asked, and made more edits that nobody requested.
- **Unrequested changes.** It sometimes makes changes or sends messages that the user did not ask for. The guide's text asks for the smallest change that fully does what was asked, and for a suggestion instead of an extra change. It helped less on coding tasks than on office tasks.
- **Formatting.** It follows formatting instructions very closely, so a rule written for an earlier model can do more than intended. The guide says to review the formatting instructions you have, and to check that they still give the format you want.
- **Reports.** It sometimes leaves important details out when it reports on its work. The guide's text asks it to name every change, and anything important that failed, was assumed, or was not read or tested.
- **Updates.** It can make many tool calls before it says anything to the user.
- **Less thinking.** To reduce thinking, the guide says to try `low` effort and add a text that asks for minimal thinking. The text cut thinking tokens by more than half on chat and coding tasks. Replies can be less thorough, and accuracy can drop on long logic problems and strict formatting rules.
- **Very long tasks.** It can keep calling tools until the context window fills, then stop without a final message. The guide's answer is compaction.
- **Refusals.** Instructions to write its reasoning in the response can trigger a `reasoning_extraction` refusal, so remove them.

## Caveats

- Read in full on 2026-12-29, as the Markdown version of the page. Vendor documentation of a product that changes.
- The guide is written for system prompts of applications. It does not mention CLAUDE.md. Unlike the Sonnet 5.5 guide, it has no section on code changes reported as done without a check, and no sentence that prefers an Opus model for the hardest work.
- Results of Anthropic's own testing are its claims. Nothing was measured here.
