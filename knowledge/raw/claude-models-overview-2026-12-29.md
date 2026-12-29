---
url: https://platform.claude.com/docs/en/models/overview
accessed: 2026-12-29
---

# Claude models overview, with Opus 5.6 and Sonnet 5.6

**Source:** https://platform.claude.com/docs/en/models/overview · **Kind:** vendor · **Accessed:** 2026-12-29

## What it says

- The four latest models are Claude Fable 5.2, Opus 5.6, Sonnet 5.6 and Haiku 5.5. Their API IDs are `claude-fable-5-2`, `claude-opus-5-6`, `claude-sonnet-5-6` and `claude-haiku-5-5`.
- **Where to start.** If you are not sure which model to use, start with Opus 5.6 for most workloads. Use Fable 5.2 for demanding reasoning and long-horizon agentic work, or when your evals on Opus 5.6 at higher effort still fall short.
- **Descriptions.** Fable 5.2 is for demanding reasoning and long-horizon agentic work. Opus 5.6 is for long-running agentic coding and knowledge work. Sonnet 5.6 is the best combination of speed and intelligence. Haiku 5.5 is for high-volume, latency-sensitive tasks such as classification, extraction and routing.
- **Price per million tokens, input and output.** Fable 5.2 $8 and $40, Opus 5.6 $4 and $20, Sonnet 5.6 $2 and $10, Haiku 5.5 from $0.10 and from $0.50. Opus 5.5 and Sonnet 5.5 have the same prices as their 5.6 versions.
- **Default effort on the Claude API.** `high` for Fable 5.2, `medium` for Opus 5.6, Sonnet 5.6 and Haiku 5.5.
- **Window and output.** All four have a 1M token context window and 128K tokens of maximum output.
- **Thinking.** Adaptive on all four, and always on for Fable 5.2, Opus 5.6 and Sonnet 5.6.
- **Data retention.** An organization that uses zero data retention should check the retention requirements before it chooses Opus 5.6 or Fable 5.2.
- Opus 5.5 and Sonnet 5.5 are still in the list of all models, and are not marked as retired. The page says to default to the latest models where possible.
- Every model ID is a pinned snapshot, including an ID without a date.

## Caveats

- Read in full on 2026-12-29, as the Markdown version of the page. It replaces the reading of 2026-12-15, when the page listed Opus 5.5 and Sonnet 5.5 as the latest and said to start with Opus 5.5.
- Vendor documentation of a product that changes. Prices are base prices. The page names cache, batch and long-context prices that differ, and gives Haiku 5.5 as a "from" price.
