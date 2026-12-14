---
paths:
  - "bin/knowledge-claims.mjs"
  - "bin/knowledge-report.mjs"
  - ".claude/workflows/knowledge-claims.js"
  - "knowledge/claims-check.json"
  - "knowledge/wiki/**"
  - "tests/knowledge-*.test.mjs"
  - ".claude/skills/knowledge/**"
---

# Knowledge claim check

> Moved from `knowledge/CLAUDE.md` ("Operations") so the detail loads only when you work on the claim check or the wiki pages. The `/knowledge` skill holds the steps of a run.

- **Claims.** `/knowledge claims` checks, independently of whoever wrote a page, that each claim is in the card it cites. `bin/knowledge-claims.mjs` (plain code) cuts every page into claims, one per sentence that links a card (a table row is one claim, and a bold label that opens a paragraph goes with its first linked sentence), and hands the claims and their cards to the committed workflow `.claude/workflows/knowledge-claims.js`. A cheap verifier per claim reads only its cited cards and says `supported`, `partial` or `unsupported`, and a skeptic then tries to refute each one it called supported or partial. A skeptic can refute a claim only by quoting the words of it that a card contradicts or lacks a checkable fact for, which makes it unsupported, or that a card only hedges or that are a conclusion the page draws from facts the cards do hold, which makes it partial. A refutation without that quote is ignored. The workflow edits nothing. You turn the verdicts into a branch and a pull request, and a person decides every change. How to fix a claim a card does not support is in `knowledge/CLAUDE.md`. The result is recorded as counts only in `knowledge/claims-check.json`: the date, how many claims were checked, how many are partial or unsupported, and how many sentences were not checked (those that cite no card, and our own statements). The last two are recorded so that a count of zero unsupported is never shown without what it leaves out, and the weekly report prints them as a `NOTE` line, not a finding: those sentences cite no card and never will, so counting them as something to review would keep the weekly issue open for good. What it cannot do: it checks only the sentences that link a card, so a sentence beside one that cites nothing is never judged, including a conclusion the page draws, and `bin/knowledge-claims.mjs` prints how many it left out. That is deliberate, because those sentences are often about this repository's own script, which no card holds and a model judged badly. For the same reason a sentence that cites a card but is the organization speaking about its own work is left out and counted too: one that says something "was not tried", "was not evaluated" or "was not adopted", and one about "the first clean run" of our own audit. The rule is a wording match and nothing smarter, so a sentence about our own work in other words is still judged, and a person reads the verdict with that in mind. A claim that leans on the sentence before it (it opens with "It", or says "the first four") carries that sentence as read-only context, which the verifier is told not to judge. The check also cannot tell whether a card was cited for the right sentence.
