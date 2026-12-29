---
reviewed: 2026-12-29
sources:
  - raw/claude-models-overview-2026-12-29.md
  - raw/claude-models-overview.md
  - raw/claude-code-model-config-2026-12-29.md
  - raw/claude-code-model-config.md
  - raw/claude-fable-5-2-whats-new.md
  - raw/prompting-claude-fable-5-2.md
  - raw/prompting-claude-opus-5-6.md
  - raw/prompting-claude-opus-5-5.md
  - raw/prompting-claude-opus-5.md
  - raw/prompting-claude-sonnet-5-6.md
  - raw/prompting-claude-sonnet-5-5.md
  - raw/prompting-claude-haiku-5-5.md
  - raw/claude-haiku-5-5-migration.md
---

# Claude models and the instructions written for them

**Status:** Research · **Reviewed:** 2026-12-29

A `CLAUDE.md` is read by whichever model the session or the subagent runs on, so it has to work on all of them. This page records which models there are, where Anthropic says to start, and which of their habits change how an instruction should be written. What goes in the file is part of the [blueprint](../../blueprint/README.md), and this page does not repeat it. Prices and defaults age fast: check the cards' dates before relying on a number.

## The models

| Model | Use it for | Price per million tokens, in and out | Default effort, API | Card |
| --- | --- | --- | --- | --- |
| Fable 5.2 | Demanding reasoning and long-horizon agentic work | $8 and $40 | `high` | [overview](../raw/claude-models-overview-2026-12-29.md) |
| Opus 5.6 | Long-running agentic coding and knowledge work | $4 and $20 | `medium` | [overview](../raw/claude-models-overview-2026-12-29.md) |
| Sonnet 5.6 | The best combination of speed and intelligence | $2 and $10 | `medium` | [overview](../raw/claude-models-overview-2026-12-29.md) |
| Haiku 5.5 | High-volume, latency-sensitive tasks | from $0.10 and from $0.50 | `medium` | [overview](../raw/claude-models-overview-2026-12-29.md) |

- All four have [a 1M token context window and 128K tokens of maximum output](../raw/claude-models-overview-2026-12-29.md).
- In Claude Code the default effort is [`medium` for all four](../raw/claude-code-model-config-2026-12-29.md), which differs from [the API's `high`](../raw/claude-models-overview-2026-12-29.md) for Fable 5.2 only.
- One effort level is [not the same amount of thinking on two models](../raw/claude-code-model-config-2026-12-29.md), and that includes [Opus 5.6 and Opus 5.5](../raw/prompting-claude-opus-5-6.md). We conclude that a setting does not carry over from one model to another.
- A request to Sonnet that sets no effort level [drops from `high` to `medium`](../raw/prompting-claude-sonnet-5-6.md) when it moves from 5.5 to 5.6.
- At default levels in Claude Code, Sonnet 5.6 [cost around 10 percent more than Sonnet 5.5](../raw/prompting-claude-sonnet-5-6.md) in Anthropic's testing.
- On Fable 5.2, [most of the gain in capability is already there at `high`](../raw/claude-fable-5-2-whats-new.md), the API default.
- The same text costs [about 30 percent more tokens on Haiku 5.5 than on Haiku 4.5](../raw/claude-haiku-5-5-migration.md), depending on the content.

**Opus 5.5 and Sonnet 5.5** were the latest versions when this page was first written, on 2026-12-15. They are [still listed, at the same prices as the 5.6 versions](../raw/claude-models-overview-2026-12-29.md). In Claude Code on the Anthropic API, `opus` and `sonnet` [now mean the 5.6 versions, and a full name such as `claude-opus-5-5` pins the older one](../raw/claude-code-model-config-2026-12-29.md). An Enterprise account [still starts on Opus 5.5](../raw/claude-code-model-config-2026-12-29.md) by default. Their rows stay in the table of habits below for that reason.

## Which one to start with

If you are not sure which model to use, Anthropic says to [start with Opus 5.6 for most workloads](../raw/claude-models-overview-2026-12-29.md). Fable 5.2 is for the case where [evals on an Opus model at higher effort still fall short](../raw/claude-fable-5-2-whats-new.md). In Claude Code, Opus is [the recommended starting point for most coding, and Sonnet suits lighter, well-scoped tasks](../raw/claude-code-model-config-2026-12-29.md). An organization with zero data retention [checks the retention requirements first](../raw/claude-models-overview-2026-12-29.md) for Opus 5.6 and Fable 5.2.

A move from 5.5 to 5.6 is no reason to rewrite instructions. The Opus 5.6 guide says to [keep the prompts that run on Opus 5.5 and change them only where you see a behavior it describes](../raw/prompting-claude-opus-5-6.md), and the Sonnet 5.6 guide says to [run the existing prompts first](../raw/prompting-claude-sonnet-5-6.md).

## What changes in an instruction

The third column is our wording for a `CLAUDE.md` line. The card holds what the guide says.

| Habit | Model | What to write | Card |
| --- | --- | --- | --- |
| Treats "never" as absolute | Fable 5.2 | "Ask for approval before deleting files", not "never delete files" | [guide](../raw/prompting-claude-fable-5-2.md) |
| Follows old cautions closely and asks for approval it does not need | Fable 5.2 | Delete a caution whose reason is gone, and name the steps that need no approval | [guide](../raw/prompting-claude-fable-5-2.md) |
| Can pause over a minor side effect, or treat another agent's warning as a rule | Opus 5.6 | Say when to go on and when to ask. State an approval that is always needed as a rule | [guide](../raw/prompting-claude-opus-5-6.md) |
| Can stop to ask more often than wanted | Sonnet 5.6 | Ask only before a step that is risky or hard to undo | [guide](../raw/prompting-claude-sonnet-5-6.md) |
| Sometimes makes changes or sends messages nobody asked for | Sonnet 5.6 | The smallest change that fully does what was asked, and a suggestion for anything more | [guide](../raw/prompting-claude-sonnet-5-6.md) |
| Restructures more, and changes more than was asked, when told it owns the code | Fable 5.2 | Leave the ownership sentence out where a small change is wanted | [guide](../raw/prompting-claude-fable-5-2.md) |
| Follows style rules closely, so a hard sentence limit can make prose choppy | Fable 5.2 | Only the style rules you need | [guide](../raw/prompting-claude-fable-5-2.md) |
| Can be hard to follow under outdated style rules, such as dropping grammar for brevity | Opus 5.6 | Remove those rules | [guide](../raw/prompting-claude-opus-5-6.md) |
| Follows formatting rules very closely, so an old one can do more than intended | Sonnet 5.6 | Review the formatting rules you already have | [guide](../raw/prompting-claude-sonnet-5-6.md) |
| Delegates readily when prompts invite it | Fable 5.2 | Review the lines that say to delegate | [guide](../raw/prompting-claude-fable-5-2.md) |
| In agentic coding, can call tools before it tells the user its plan | Opus 5.6 | Ask for the plan in a sentence or two, then short updates | [guide](../raw/prompting-claude-opus-5-6.md) |
| Gets to work quickly on a loosely specified task | Opus 5.5 | Say which sources to look through first | [guide](../raw/prompting-claude-opus-5-5.md) |
| Verifies its own work, and over-verifies when told to | Opus 5 | No "double-check your answer" and no final verification step | [guide](../raw/prompting-claude-opus-5.md) |
| Can report a code change as done without a check at `low` effort | Sonnet 5.5 | Name a real check | [guide](../raw/prompting-claude-sonnet-5-5.md) |
| Can report a code change as done without a check at `low` and `medium` effort | Haiku 5.5 | Name a real check: tests, type checker or build | [guide](../raw/prompting-claude-haiku-5-5.md) |
| Sometimes leaves important details out of its report | Sonnet 5.6 | Name what a report must hold: every change, and what failed, was assumed or was not tested | [guide](../raw/prompting-claude-sonnet-5-6.md) |

**Checks on Sonnet 5.6.** At lower effort levels it [also checks its work less](../raw/prompting-claude-sonnet-5-6.md). Its guide offers no text for this, so naming a real check, as for Sonnet 5.5, is our conclusion.

**Thinking.** Set the effort level instead of asking for less thinking. On Fable 5.2, a line that asks for direct answers [does not stop thinking at `medium` and above](../raw/prompting-claude-fable-5-2.md). On Sonnet 5.5, such a request [does not reliably reduce thinking](../raw/prompting-claude-sonnet-5-5.md). Sonnet 5.6 differs: a text in its guide [cut thinking tokens by more than half, and replies can be less thorough with it](../raw/prompting-claude-sonnet-5-6.md). That is a reason to keep such a line out of a file that every model reads. Our advice is to leave out "think carefully" too, which we draw from one result. Removing it from a chat product [made Opus 5.5 reply sooner with no clear decline in quality](../raw/prompting-claude-opus-5-5.md).

**Long unattended runs.** Opus 5.6 [can leave work unfinished out of caution](../raw/prompting-claude-opus-5-6.md), and Opus 5.5 [can end a turn with a progress update](../raw/prompting-claude-opus-5-5.md). Fable 5.2 [can stop before the work is done](../raw/prompting-claude-fable-5-2.md), and Haiku 5.5 [can stop early with a long system prompt at `low` effort](../raw/prompting-claude-haiku-5-5.md). On very long tasks, Sonnet 5.6 [can fill its context window and stop without a final message](../raw/prompting-claude-sonnet-5-6.md). The guides give text or a setting for this. The text belongs in the prompt of the unattended run and not in a `CLAUDE.md`, because that file also loads where a person is watching.

**Refusals.** Do not ask a model to write its reasoning into the reply: that can be declined as `reasoning_extraction` on [Fable 5.2](../raw/prompting-claude-fable-5-2.md), [Opus 5.6](../raw/prompting-claude-opus-5-6.md) and [Sonnet 5.6](../raw/prompting-claude-sonnet-5-6.md). In Claude Code on the Anthropic API, a request that Fable 5.2, Opus 5.6 or Opus 5.5 declines [runs again on Opus 5 for biology and on Opus 4.8 for cybersecurity](../raw/claude-code-model-config-2026-12-29.md). For Sonnet 5.6 it [runs again on Sonnet 5.5 for biology and on Sonnet 5 for cybersecurity](../raw/claude-code-model-config-2026-12-29.md). The first request of a session carries the `CLAUDE.md`, and in a repository with security or biology material [that context alone can trigger the switch](../raw/claude-code-model-config-2026-12-29.md).

## The rule this organization draws from it

Write for the smallest model that will read the file, with two exceptions: state a check instead of a ritual, and give a scope and a reason instead of a bare "never". This is our conclusion. No Anthropic page says it.

## What is unverified

- **That the guides apply to a `CLAUDE.md`.** They are written for applications that send their own system prompt, and no guide mentions a `CLAUDE.md`. The Opus 5.6 guide says that [its prompts do not need to be added to Claude Code itself](../raw/prompting-claude-opus-5-6.md). So do not copy a guide's text into the file. Use the habit to choose the wording of a line you need anyway. The Fable 5.2 guide [names instruction files, as a place where caution builds up](../raw/prompting-claude-fable-5-2.md). That the same wording works in a `CLAUDE.md` is an inference.
- **That the Opus 5 verification advice holds for Opus 5.5 and 5.6.** The Opus 5.5 guide calls the Opus 5 patterns a reasonable starting point, and the Opus 5.6 guide starts from the prompts for 5.5. Neither repeats this one.
- **That a concrete check is harmless on the largest models.** No page that was read says so. On 2026-12-15 this page cited Claude Code's documentation for the view that reminders to test or check are usually unnecessary on Fable models. That statement was not found there on 2026-12-29.
- **Any test of our own.** No instruction was compared across models here.
- **How long Haiku 4.5 stays selectable in Claude Code.** It was not looked up.

## Related

- [LLM wiki, llms.txt and RAG](llm-wiki-and-llms-txt.md): how the organization's documents serve agents.
