---
url: https://platform.claude.com/docs/en/models/fable-5-2/whats-new-fable-5-2
accessed: 2026-12-15
---

# What is new in Claude Fable 5.2

**Source:** https://platform.claude.com/docs/en/models/fable-5-2/whats-new-fable-5-2 · **Kind:** vendor · **Accessed:** 2026-12-15

## What it says

- For most workloads, start with the latest Opus model. Move to Fable 5.2 when evals on an Opus model at higher effort still do not meet the requirements.
- Adaptive thinking is always on. A request that turns it off returns a 400 error, and effort controls the depth.
- The API default effort is `high`, and most of the gain in capability is already there at that level.
- Prices per million tokens are $8 for input, $40 for output and $0.20 for cache reads. Fable 5.1 cost $10 and $50.
- No other model except Claude Mythos 5.2 reads its thinking blocks, so a conversation that moves to another model loses that reasoning.
- Behaviors listed: lines that ask for less thinking do not stop it at `medium` and above, a turn can end before the work is done, what the prompt says about code ownership matters, and the model follows style rules closely.

## Caveats

- Read in full on 2026-12-15, as the Markdown version of the page. Vendor documentation of a product that changes.
- Results of Anthropic's own testing are its claims. Nothing was measured here.

**Re-read:** 2026-12-29 — read in full. One fact changed: Opus 5.6 now reads its thinking blocks too, so the sixth point above holds for every model except Mythos 5.2 and Opus 5.6. The advice to start with the latest Opus model, the effort default and the prices are as recorded.
