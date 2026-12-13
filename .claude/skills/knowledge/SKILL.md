---
name: knowledge
description: Maintain the knowledge/ wiki. Ingest a source into a source card and the wiki pages it changes, answer a question from the wiki with citations, lint the wiki for contradictions, orphans and stale pages, or check its claims, which runs the committed claim-check workflow to see whether each claim is in the card it cites. Use when the user types /knowledge, or asks to add research to the wiki, to ask the wiki, to check it, or to verify its claims against their sources.
disable-model-invocation: true
---

# knowledge

Maintain the LLM-maintained wiki in `knowledge/`, in the shape of Karpathy's pattern: immutable source cards in `knowledge/raw/`, interpreting pages in `knowledge/wiki/`, an index, an append-only log, and a schema. A person reviews every change in a pull request.

## First

Read `knowledge/CLAUDE.md`. It is the schema: the shapes of a card, a page and a log entry, the rules, and the checks. Do not rely on memory of it. Then pick the operation from the argument: `ingest <url, file or topic>`, `query <question>`, `lint`, or `claims`. With none, ask which.

## Ingest

1. **Read the source yourself**, in full where you can. If a fetch fails or a page is only partly read, say so in the card. Do not describe what you did not read.
2. **Write the card first**, `knowledge/raw/<slug>.md`: frontmatter `url` and `accessed` (today), then what it says, quotes of at most 25 words only where the wording matters, and caveats. Record who checked each fact: you, a tool, or a person.
3. **Update or create the wiki pages** the source changes. A new page needs frontmatter with `reviewed` (today) and `sources`, the visible `**Status:** … · **Reviewed:** …` line, and a section of what is unverified. Every claim cites a card with `../raw/<slug>.md`.
4. **Update the index** (`knowledge/README.md`) and, for a new page, add its `pages` entry in `docs.config.mjs` with `out` as `knowledge/<slug>.html`.
5. **Append to the log**, `## [today] ingest | title`, with one to three lines. Never edit an earlier entry.
6. **Check**: `node bin/check.mjs`, which runs `bin/knowledge-parity.mjs` and checks the links, and `node bin/knowledge-report.mjs`. While `docs.config.mjs` exists, also run `node design/source/docs-kit/build.mjs --check`, and stage new files with `git add` before it, because it reads `git ls-files` (`bin/check.mjs` also reads untracked files).

## Query

Answer from the wiki and cite the pages. If the question is not covered, say so plainly instead of answering from memory, and offer to ingest a source. If the answer is new knowledge worth keeping, offer to file it as a page, then follow Ingest.

## Lint

Read every page and card, run `node bin/knowledge-report.mjs`, and report as a table: page or card, problem, suggested fix. Look for:

- a contradiction between two pages
- a claim with no card behind it, or a card that says less than the page claims
- a page whose card has since been superseded
- an orphan card, a dead citation, or a page missing from the index
- a `reviewed` date older than 180 days, or one set without re-reading the sources

Report only. Fix what the person asks you to, and append a `lint` entry to the log for any change.

## Claims

Lint is you reading the pages, so it is only as independent as you are. The claim check is the independent one: a committed workflow gives each claim to a verifier that sees only the cards that claim cites, then to a skeptic that tries to knock it down. A claim is one sentence that links a card. A table row is one claim, and a bold label that opens a paragraph goes with its first linked sentence. Sentences beside a cited one that cite nothing are not checked, and `node bin/knowledge-claims.mjs` prints on stderr how many it left out.

1. **Confirm the person wants it, and say the size first.** The workflow starts one cheap-model agent per claim, so it costs real tokens: the first agent for every claim, and a second for each claim the first did not call unsupported. Run `node bin/knowledge-claims.mjs` and read the stderr line it prints, which gives the number of claims. Tell the person that number and that it can mean up to twice as many agents, and go on only when they have asked for the check.
2. **Build the input.** `node bin/knowledge-claims.mjs --frames <scratchpad>/frames`. Plain code cuts the pages into claims, so what counts as a claim never depends on a model. It writes one file per claim (the claim, its context and the cards it cites) into that folder and prints a short JSON list of ids and hashes on stdout. The stderr line also gives the number of sentences it skipped, those that cite no card and those that cite one but are the organization's own statement ("was not tried", its own first clean run): report both numbers with the claim count. It exits 3 when a page cites a card that does not exist: fix that first, it is a dead citation.
3. **Run the workflow `knowledge-claims`** (`.claude/workflows/knowledge-claims.js`, a saved workflow, run by its name) with that printed JSON as its `args`, exactly as printed. It is short on purpose: the text of the claims and cards stays in the files, and each verifier reads its own, so nothing long is copied by you. Do not generate a script for it: the committed one is reviewed like code, and a script written per run is not.
4. **Record the counts.** Save the object the workflow returns to `<scratchpad>/claims-results.json` and run `node bin/knowledge-claims.mjs --record <scratchpad>/claims-results.json`. That writes `knowledge/claims-check.json`, the one file that holds the result, and it holds counts only. Never write it by hand. If it stops because a claim has no verdict, the run did not finish: run the workflow again rather than editing the results.
5. **Turn the verdicts into proposed changes, not changes.** For each claim whose `final` is `unsupported` or `partial`, read the claim, the card and the verifier's `reason`, then propose one of two fixes on a branch: change the page to say what the card says, or ingest a source that does support it (follow Ingest). A person decides each one in the pull request. A refuted claim is not always a wrong page, since a card can be too thin, so say which you think it is.
6. **Handle the stale ones.** A claim whose `stale` list is not empty cites a card that a later card has replaced on the same URL. Point the page at the newer card and say in the page what changed. A fact that changed is a new dated card and a sentence saying it replaced the earlier reading. Never rewrite the old card.
7. **Close out.** Append a `lint` entry to the log, run `node bin/check.mjs` and `node bin/knowledge-report.mjs`, commit with `writing-commits`, and open the pull request with `creating-prs`. Never bump `reviewed`: it means you re-read the sources, and a verdict is not that.

The pull request may list the claims, because the wiki is public content. An issue, a job summary or a log holds counts only, and never says which repository lacks which protection. `freshness.yml` already turns the counts into its weekly issue.

**What this check cannot do.** It judges only the sentences that link a card, so an uncited sentence next to a cited one is never judged, including a conclusion the page draws. Tell the person how many were left out. That is deliberate: those sentences are often about this repository's own script, which no card can hold, and a model judged them badly in testing. It also cannot tell whether a card was cited for the right sentence. A verifier that reads only a card can miss the claims that matter, and `supported` means the card does not contradict the claim, not that the claim is true. A person still reads what the check calls unsupported, and what it passes is not proven.

## Rules

- **The repository is public.** No secret, no credential, no personal detail, and no per-repository finding from the org audit.
- **Never bump `reviewed` to clear the report,** and never set it to a future date. It means you re-read the sources.
- **Never rewrite a card to fit a conclusion.** To record a re-read, append a `**Re-read:** YYYY-MM-DD` line saying what changed and leave `accessed` alone. A reading that changes the facts is a new card.
- **Do not restate the standard.** Link to `blueprint/` and the README.
- **Edit nothing outside `knowledge/`,** except the `docs.config.mjs` line a new page needs.
- Commit with `writing-commits` and open the pull request with `creating-prs`. Never push to `main`.
