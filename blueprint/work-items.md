# Work items

How an item in the private tracker (the `M3L` Jira project) is written. Every
item has the same fields, the same description parts in the same order and the
same style, so the only difference between two items is what they say. A reader
who knows one item knows where to look in all of them.

This page holds structure only. Never copy a title, date, note or status from the
tracker into a public file: see
[Public intake and internal planning](tracking.md#public-intake-and-internal-planning).

## Fields

| Field | Rule |
| ----- | ---- |
| Summary | One outcome, at most 80 characters, written by the rules in [Summary](#summary) |
| Type | One of the nine types in [Types](#types) |
| Component | Exactly one: the repository name, or `.github` for the organization |
| Labels | At least one `kind:*` label from [Labels](#labels), plus the `area:*` labels carried over from GitHub. Nothing else |
| Parent | Required for a **Story** and a **Sub-task**. Optional for a **Task** and a **Feature**. Never on an **Epic** |
| Due date | Only when there is a date to look at the item again. Never a guess |
| Assignee | Left to the component lead |

## Summary

The summary is the one field every list, board and search shows, so it has to
make sense alone. It names one outcome. Everything else goes in the description.

**Rules for every type:**

| # | Rule | Why |
| - | ---- | --- |
| 1 | One outcome per title. An "and" that joins two pieces of work means two items. An "and" inside one thing is fine ("light and dark theme") | A small item that can be tested is one thing to finish, and one report covers one issue |
| 2 | Aim for 60 characters, about 10 words. The cap is 80 | A longer title is cut off in a list |
| 3 | It makes sense without the description and is unique within its component | A reader must tell two items apart from the list |
| 4 | No condition, date or schedule ("after", "once", "until", "only if", "with each release"). Put it in **Due date**, `## Why` or `## Open questions`. A **Bug**'s "when Z" is the exception: it is the trigger | The title is a label, and the detail belongs in the description |
| 5 | It names work that can finish. No ongoing verb ("Keep", "Hold", "Maintain", "Grow"). A standing duty becomes one item per occurrence, or a check | An item that can never be **Done** hides real progress |
| 6 | Plain text, no backticks or Markdown. A name from code is written as it is, with its case, even at the start | Jira shows the summary as plain text |
| 7 | Name the thing: no "some", "several" or "too few", and no count of bundled items | A quantifier says nothing a reader can act on |
| 8 | Sentence case, no full stop, British spelling, no type, repository or area prefix | The type, the component and the labels are fields |
| 9 | A gap that recurs across repositories has one wording, repeated word for word. The reason that is specific to a repository goes in `## Why` | One search finds every instance |

**Form by type:**

| Type | Form | Example (invented) |
| ---- | ---- | ------------------ |
| **Epic** | An outcome noun phrase: the deliverable or end state, with no leading verb | Signed release pipeline for every plugin |
| **Feature** | A verb and the capability, as a short phrase. The benefit goes in `## Why` | Add a dark variant of the docs theme |
| **Story** | A verb and the increment it delivers. Never "As a …": the reader goes in `## Why` | Sign release tarballs with the org key |
| **Task** | A verb and an object, from the verb list below | Replace the lint script with the shared config |
| **Sub-task** | A verb and the piece | Update the release checklist |
| **Bug** | What is observed, in the present tense: "X does Y when Z". The fix is never the title | The statusline shows the old model after /model |
| **Gap** | "No X in Y" when something is absent, otherwise the subject and the shortfall with its reason. A Scorecard gap is "CHECK scores N because REASON" | No rollback step in the deploy workflow |
| **Debt** | A verb and the shortcut: "Remove …" or "Replace …". A scheduled removal is **Debt** | Remove the temporary Node 22 lane |
| **Verify** | One claim, as a present-tense statement that is true if it holds. No hedge ("could"), no question, no topic | The hook input carries the agent type |

**Verbs for a work type**, one meaning each: Add, Remove, Replace, Update, Move,
Rename, Publish, Migrate, Document, Test, and Decide (a decision with a named
owner). Avoid "Keep", "Hold", "Look into", "Handle", "Improve", "Support" and
"Work on". "Investigate" is a **Verify**, so write the claim instead.

**Grounded on** four pages, each read in full:

| Source | What it supports here |
| ------ | --------------------- |
| [APM, product and work breakdown structures](https://www.apm.org.uk/resources/find-a-resource/use-of-product-breakdown-structures-and-work-breakdown-structures/) | A product or outcome is a noun ("Test Plan") or a past-tense outcome. An activity is a verb and a noun ("Install Servers"). The two are kept apart: the **Epic** and **Task** forms |
| [Mozilla, bug writing guidelines](https://bugzilla.mozilla.org/page.cgi?id=bug-writing.html) | About 10 words or under 60 characters. It identifies the report quickly and uniquely and explains the problem, not the solution. One report per issue: rules 1 to 3, the **Bug** form |
| [Mountain Goat, user stories](https://www.mountaingoatsoftware.com/agile/user-stories) | A story is small enough to finish in a sprint and testable. The "As a … I want …" template is optional: rules 1 and 5, the **Story** form |
| [Atlassian, epics, stories and initiatives](https://www.atlassian.com/agile/project-management/epics-stories-themes) | An epic groups related stories under a larger goal: the **Epic** form |

This is practice, not a standard that requires each rule. The wording of rules 4
to 9 and of the **Gap**, **Debt** and **Verify** forms is this organization's own.

## Description

Six parts, always in this order. The first is a line, the other five are `##`
headings. A part with nothing to say holds `None.`, so a reader knows it was
considered and not forgotten.

| # | Part | What it holds |
| - | ---- | ------------- |
| 1 | Identity line, no heading | Where the item came from, in one of the forms below. A later run finds the item by this line, so write it exactly |
| 2 | `## Why` | The reason the item exists: the impact, the standard missed or the claim at stake, in 1 to 4 sentences |
| 3 | `## What` | The change, check or decision. Paths, commands and a bullet list for the scope |
| 4 | `## Done when` | A checklist of results anyone can verify. Results, not activities: "the score is recorded", never "look at the score" |
| 5 | `## Open questions` | Each thing not decided or not checked, with what would settle it |
| 6 | `## Links` | Related keys, pull requests, issues and sources, one per bullet, as a full URL or a bare key |

**Identity line forms:**

| Source | Line |
| ------ | ---- |
| A GitHub issue | `Moved from GitHub: https://github.com/monte3l/REPO/issues/N (REPO #N).` |
| A ROADMAP entry | `Tracked from: REPO ROADMAP.md, SECTION, ID.` |
| A SECURITY.md item | `Tracked from: REPO SECURITY.md, ID.` |
| Work that began in the tracker | `Raised internally: ORIGIN.` where ORIGIN is a pull request review, a parent Epic's plan or an audit, named in a few words |

## Types

| Type | Use it for | Why holds | What holds | Done when holds |
| ---- | ---------- | --------- | ---------- | --------------- |
| **Epic** | A goal made of several pieces of work | The outcome and who benefits | The goal and the planned child items | The outcome, not the children |
| **Story** | One deliverable step of an Epic | "Step N of KEY", then the reason for this step | The scope of the step | What this step delivers |
| **Feature** | One new capability that stands alone | The problem and who has it | The proposal, and the alternatives that were considered | The capability works and its docs and tests exist |
| **Task** | Other actionable work | The reason it is needed now | The steps' scope, as a list | The state afterwards |
| **Sub-task** | A small piece of a Task, Feature or Story | "Part of KEY", then the reason | The piece | The piece is finished |
| **Bug** | Something broken, or different from the docs | The impact and who meets it | Three bullets, **Steps**, **Expected** and **Actual**, then the version or setup | A fix, and a test for its cause |
| **Gap** | Drift between docs, code and the standard | The standard, and how far short the project falls | What would close it, or the upstream change it waits for | The gap is closed, or the limit is recorded as accepted |
| **Debt** | A known shortcut to repay, or a removal scheduled | The shortcut and what it costs to keep | The repayment | The shortcut is gone and nothing relies on it |
| **Verify** | A claim to check before it can be relied on | The claim as stated, its source and its `checked` date | How it will be checked | The result is recorded with its source, the roadmap line is updated or removed, and the `checked` date is current |

## Labels

Every item carries at least one `kind:*` label. When the source does not state
the category, choose the one that fits best, so no item goes without. The
`area:*` labels carried over from GitHub stay. GitHub's own labels
(`enhancement`, `question`, `documentation`) are removed when an item is written
to this standard, because the `kind:` label says the same thing in one
vocabulary.

| Label | Use it for |
| ----- | ---------- |
| `kind:roadmap` | A goal a public `ROADMAP.md` lists, or a step of one. A **Story** under a roadmap **Epic** carries it too |
| `kind:unverified` | A claim not yet checked against a source |
| `kind:accepted-limit` | A shortfall the owners accepted for now |
| `kind:known-issue` | A defect or gap with a fix planned |
| `kind:improvement` | A new capability or better behaviour that no roadmap lists |
| `kind:maintenance` | Upkeep of what exists: docs back in step with code, pins, retests, removing an expired entry |

A limit with a fix planned carries both `kind:accepted-limit` and
`kind:known-issue`. Add a value only when none of the six fits, and update this
table and `jira-mapping.md` in the same change.

## Completeness

An item is **non-compliant** when a part is missing or too vague to act on. Mark
it, and do not guess: the flag is the useful output.

**Blocking.** Do not create the item until the author fixes it, and flag it when
restyling an existing one:

| Case | What is missing |
| ---- | --------------- |
| `## Done when` is `None.` | A result anyone could verify |
| A **Bug** with no **Steps**, **Expected** or **Actual** | A way to reproduce it |
| A **Verify** with no source or no `checked` date | Where the claim comes from and when it was last examined |
| A **Story** or **Sub-task** with no parent | The piece of work it belongs to |
| A **Done** item with no evidence | A pull request, commit or result that shows it was done |

**Advisory.** Create the item and put the point under `## Open questions`:

- no named decider or owner for a decision;
- no pass criterion or threshold ("fast enough", "reliable");
- a term the item never defines;
- two undecided routes in one item;
- several pieces of work bundled in one item, which suggests splitting it.

**Where a flag goes.** Each flagged point is a question under
`## Open questions` that says what would settle it, for example "Who decides
whether `network.strictAllowlist` is set? The owner of the sandbox Epic." Never
invent the answer, and never write the flag into the body of another part.

## Style

- Plain, short sentences that say why. Write a fact once, in the part it belongs to.
- In the description, code, paths, commands and flags go in backticks. Dates as `YYYY-MM-DD`.
- Numbers instead of adjectives: "3 of 145 calls", not "a few".
- Bold, never italics. No emoji. Lists for scope, tables for tabular data.
- A link is a full URL or a bare key, never "see above".
- Never a secret, a token or a private person's detail.

## Example

A **Bug** moved from a GitHub issue. The content is invented to show the shape.

```text
Summary:   The statusline shows the wrong model after /model
Type:      Bug
Component: example-repo
Labels:    area:hooks
```

```markdown
Moved from GitHub: https://github.com/monte3l/example-repo/issues/12 (example-repo #12).

## Why

A reader trusts the status line to name the model that answers. After a switch it
names the old one, so cost and latency are attributed to the wrong model.

## What

- **Steps:** start a session, run `/model`, pick another model.
- **Expected:** the status line shows the new model on the next prompt.
- **Actual:** it shows the old model until the session restarts.
- **Setup:** version 1.4.0, macOS.

## Done when

- [ ] The status line shows the new model on the prompt after a switch.
- [ ] A test fails without the fix and passes with it.

## Open questions

- Whether the model name arrives in the hook input or must be read from the
  transcript. A one-line probe settles it.

## Links

- https://github.com/monte3l/example-repo/issues/12
```

## Keeping it consistent

[`triaging-tracker`](https://github.com/monte3l/.github/tree/main/.claude/skills/triaging-tracker)
writes every item it creates in this shape, and its restyle flow rewrites an
older item into it after the owner approves the list. A person who creates an
item by hand follows the same page.
