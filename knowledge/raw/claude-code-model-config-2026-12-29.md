---
url: https://code.claude.com/docs/en/model-config
accessed: 2026-12-29
---

# Claude Code: model configuration, with Opus 5.6 and Sonnet 5.6

**Source:** https://code.claude.com/docs/en/model-config · **Kind:** vendor · **Accessed:** 2026-12-29

## What it says

- **Default effort in Claude Code.** `medium` for Fable 5.2, Opus 5.5 and later, Sonnet 5.5 and later, and Haiku 5.5. `xhigh` for Opus 4.7, and `high` for the other models in the page's effort table.
- The effort scale is calibrated per model, so one level name is not the same amount of thinking on two models.
- **Aliases.** On the Anthropic API, `opus` gives Opus 5.6, `sonnet` gives Sonnet 5.6 and `haiku` gives Haiku 5.5. `opus` and `sonnet` moved to 5.6 in Claude Code v2.1.354. An alias moves over time. A full name such as `claude-opus-5-5` pins the version.
- **Default model.** Opus 5.6 for Pro, Max, Ultra, Team and Anthropic API accounts. Opus 5.5 for Enterprise, where the organization must allow Opus 5.6. Sonnet 5.6 for a `claude setup-token` token on a machine with no saved login, such as a CI runner.
- **What each alias is for.** Opus is the recommended starting point for most coding and other complex, multi-step work. Sonnet suits lighter, well-scoped tasks. Haiku is for simple tasks.
- No Fable model is the default for any account type. It is chosen with `/model fable` or `--model fable`. Fable 5.2 needs Claude Code v2.1.321 or later.
- **Fallback after a safety refusal, on the Anthropic API.** For Fable 5.2, Opus 5.6 and Opus 5.5, a request flagged for biology runs again on Opus 5, and one flagged for cybersecurity on Opus 4.8. For Sonnet 5.6, a cybersecurity request runs again on Sonnet 5 and a biology request on Sonnet 5.5. For Sonnet 5.5, a cybersecurity request runs again on Sonnet 5, and a biology request ends with a refusal.
- **CLAUDE.md can trigger it.** Fallback can start on the first request of a session, because that request carries workspace context such as the CLAUDE.md content and git status. A repository that contains security or biology material can trip the classifier on that context alone.
- The session stays on the fallback model after a fallback. `/model` returns to the first one.
- **Thinking words.** Claude Code recognizes `ultrathink`. It passes phrases such as "think", "think hard" and "think more" through as ordinary prompt text.
- Thinking cannot be turned off on Opus 5.5 and later, Sonnet 5.5 and later, Haiku 5.5 or the Fable models. The effort level changes how much they think.

## Caveats

- Read in part on 2026-12-29, as the Markdown version of the page: available models, aliases, Fable, the `default` and `opusplan` settings, automatic fallback, effort and thinking, and the version history. The rest was only searched for "5.6", for reminders and for verification.
- It replaces the reading of 2026-12-15. That one recorded a statement that reminders to test or check are usually unnecessary for Fable models. A search on 2026-12-29 did not find it on this page, or in the file with the full text of the Claude Code documentation.
- Vendor documentation of a product that changes.
