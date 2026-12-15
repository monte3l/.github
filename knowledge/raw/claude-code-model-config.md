---
url: https://code.claude.com/docs/en/model-config
accessed: 2026-12-15
---

# Claude Code: model configuration

**Source:** https://code.claude.com/docs/en/model-config · **Kind:** vendor · **Accessed:** 2026-12-15

## What it says

- **Default effort in Claude Code.** Fable 5.2, Opus 5.5, Sonnet 5.5 and Haiku 5.5 default to `medium`. Opus 4.7 defaults to `xhigh`, and the other models in the page's effort table to `high`.
- The effort scale is calibrated per model, so one level name is not the same amount of thinking on two models.
- No Fable model is the default for any account type. It is chosen with `/model fable` or `--model fable`. Fable 5.2 needs Claude Code v2.1.321 or later.
- For Fable models the page says reminders to test or check are usually unnecessary, because the model verifies its own work with less prompting.
- **Fallback after a safety refusal.** For Fable models and Opus 5.5, a request flagged for biology runs again on Opus 5, and one flagged for cybersecurity on Opus 4.8. For Sonnet 5.5, a cybersecurity request runs again on Sonnet 5, and a biology request ends with a refusal.
- The session stays on the fallback model after a fallback. `/model` returns to the first one.

## Caveats

- Read in part on 2026-12-15: the parts on Fable, automatic fallback, effort levels and their order. The rest of the page was only searched for effort defaults and model names.
- Vendor documentation of a product that changes.
