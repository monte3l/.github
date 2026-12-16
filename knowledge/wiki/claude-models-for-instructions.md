---
reviewed: 2026-12-15
sources:
  - raw/claude-models-overview.md
  - raw/claude-code-model-config.md
  - raw/claude-fable-5-2-whats-new.md
  - raw/prompting-claude-fable-5-2.md
  - raw/prompting-claude-opus-5-5.md
  - raw/prompting-claude-opus-5.md
  - raw/prompting-claude-sonnet-5-5.md
  - raw/prompting-claude-haiku-5-5.md
  - raw/claude-haiku-5-5-migration.md
---

# Claude models and the instructions written for them

**Status:** Research · **Reviewed:** 2026-12-15

A `CLAUDE.md` is read by whichever model the session or the subagent runs on, so it has to work on all of them. This page records which models there are, where Anthropic says to start, and which of their habits change how an instruction should be written. What goes in the file is part of the [blueprint](../../blueprint/README.md), and this page does not repeat it. Prices and defaults age fast: check the cards' dates before relying on a number.

## The models

| Model | Use it for | Price per million tokens, in and out | Default effort, API | Card |
| --- | --- | --- | --- | --- |
| Fable 5.2 | Demanding reasoning and long-horizon agentic work | $8 and $40 | `high` | [overview](../raw/claude-models-overview.md) |
| Opus 5.5 | Long-running agentic coding and knowledge work | $4 and $20 | `medium` | [overview](../raw/claude-models-overview.md) |
| Sonnet 5.5 | The best combination of speed and intelligence | $2 and $10 | `high` | [overview](../raw/claude-models-overview.md) |
| Haiku 5.5 | High-volume, latency-sensitive tasks | from $0.10 and from $0.50 | `medium` | [overview](../raw/claude-models-overview.md) |

- All four have [a 1M token context window and 128K tokens of maximum output](../raw/claude-models-overview.md).
- In Claude Code the default effort is [`medium` for all four](../raw/claude-code-model-config.md), which differs from [the API's `high`](../raw/claude-models-overview.md) for Fable 5.2 and Sonnet 5.5.
- One effort level is [not the same amount of thinking on two models](../raw/claude-code-model-config.md). We conclude that a setting does not carry over from one model to another.
- On Fable 5.2, [most of the gain in capability is already there at `high`](../raw/claude-fable-5-2-whats-new.md), the API default.
- Opus 5.5 at its default `medium` [matched or beat Opus 5 at `high` on coding and knowledge work](../raw/prompting-claude-opus-5-5.md), by Anthropic's own account.
- The same text costs [about 30 percent more tokens on Haiku 5.5 than on Haiku 4.5](../raw/claude-haiku-5-5-migration.md), depending on the content.

## Which one to start with

If you are not sure which model to use, Anthropic says to [start with Opus 5.5 for most workloads](../raw/claude-models-overview.md). Fable 5.2 is for the case where [evals on an Opus model at higher effort still fall short](../raw/claude-fable-5-2-whats-new.md). For the hardest long-horizon work, the Sonnet 5.5 guide [points to an Opus model](../raw/prompting-claude-sonnet-5-5.md).

## What changes in an instruction

| Habit | Model | What to write | Card |
| --- | --- | --- | --- |
| Treats "never" as absolute | Fable 5.2 | "Ask for approval before deleting files", not "never delete files" | [guide](../raw/prompting-claude-fable-5-2.md) |
| Follows old cautions closely and asks for approval it does not need | Fable 5.2 | Delete a caution whose reason is gone, and name the steps that need no approval | [guide](../raw/prompting-claude-fable-5-2.md) |
| Follows style rules closely, so a hard sentence limit can make prose choppy | Fable 5.2 | Only the style rules you need | [guide](../raw/prompting-claude-fable-5-2.md) |
| Restructures more, and changes more than was asked, when told it owns the code | Fable 5.2 | Leave the ownership sentence out where a small change is wanted | [guide](../raw/prompting-claude-fable-5-2.md) |
| Delegates readily when prompts invite it | Fable 5.2 | Review the lines that say to delegate | [guide](../raw/prompting-claude-fable-5-2.md) |
| Verifies its own work, and over-verifies when told to | Opus 5 | No "double-check your answer" and no final verification step | [guide](../raw/prompting-claude-opus-5.md) |
| Gets to work quickly on a loosely specified task | Opus 5.5 | Say which sources to look through first | [guide](../raw/prompting-claude-opus-5-5.md) |
| Can report a code change as done without a check at `low` effort | Sonnet 5.5 | Name a real check | [guide](../raw/prompting-claude-sonnet-5-5.md) |
| Can report a code change as done without a check at `low` and `medium` effort | Haiku 5.5 | Name a real check: tests, type checker or build | [guide](../raw/prompting-claude-haiku-5-5.md) |

**Thinking.** Set the effort level instead of asking for less thinking. On Fable 5.2, a line that asks for direct answers [does not stop thinking at `medium` and above](../raw/prompting-claude-fable-5-2.md). On Sonnet 5.5, such a request [does not reliably reduce thinking](../raw/prompting-claude-sonnet-5-5.md). Our advice is to leave out "think carefully" too, which we draw from one result. Removing it from a chat product [made Opus 5.5 reply sooner with no clear decline in quality](../raw/prompting-claude-opus-5-5.md).

**Long unattended runs.** Opus 5.5 [can end a turn with a progress update](../raw/prompting-claude-opus-5-5.md), Fable 5.2 [can stop before the work is done](../raw/prompting-claude-fable-5-2.md), and Haiku 5.5 [can stop early with a long system prompt at `low` effort](../raw/prompting-claude-haiku-5-5.md). The guides give text for this. It belongs in the prompt of the unattended run and not in a `CLAUDE.md`, because that file also loads where a person is watching.

**Refusals.** Do not ask a model to write its reasoning into the reply: on Fable 5.2 that [can be declined as `reasoning_extraction`](../raw/prompting-claude-fable-5-2.md). In Claude Code, a request that Fable 5.2 or Opus 5.5 declines [runs again on Opus 5 for biology and on Opus 4.8 for cybersecurity](../raw/claude-code-model-config.md).

## The rule this organization draws from it

Write for the smallest model that will read the file, with two exceptions: state a check instead of a ritual, and give a scope and a reason instead of a bare "never". This is our conclusion. No Anthropic page says it.

## What is unverified

- **That the guides apply to a `CLAUDE.md`.** They are written for system prompts, and none of the cards records a mention of a `CLAUDE.md`. The Fable 5.2 guide [names instruction files, as a place where caution builds up](../raw/prompting-claude-fable-5-2.md). That the same wording works in a `CLAUDE.md` is an inference.
- **That the Opus 5 verification advice holds for Opus 5.5.** The Opus 5.5 guide calls the Opus 5 patterns a reasonable starting point and does not repeat this one.
- **That a concrete check is harmless on the largest models.** No page that was read says so. For Fable models, Claude Code's documentation calls reminders to test or check [usually unnecessary](../raw/claude-code-model-config.md).
- **Any test of our own.** No instruction was compared across models here.
- **How long Haiku 4.5 stays selectable in Claude Code.** It was not looked up.

## Related

- [LLM wiki, llms.txt and RAG](llm-wiki-and-llms-txt.md): how the organization's documents serve agents.
