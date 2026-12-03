# Jira mapping for triaging-tracker

What the skill creates in Jira for each kind of item, and how it finds an item
again. Read it before creating anything. Facts about the site were read on
2026-12-02: re-check one with the MCP if it matters.

## The shape of every item

Every item the skill creates or restyles follows
[`blueprint/work-items.md`](../../../../blueprint/work-items.md): the field rules
(summary, component, labels, parent, due date), the six description parts in
order (identity line, `## Why`, `## What`, `## Done when`, `## Open questions`,
`## Links`, with `None.` for an empty part) and one row per issue type saying what
each part holds. Read it before drafting a summary or a description. The tables
below say which type, label and due date a category gets. That page says how the
item is written.

## The site

| Fact | Value |
| --- | --- |
| Site | `monte3l.atlassian.net` |
| Work project | `M3L`. Issue types: Epic, **Sub-task** (a small piece of a Task, Feature or Story; needs a parent), Task, **Story** (one deliverable step of an Epic; needs a parent Epic), **Feature** (a new capability), **Bug**, **Verify** (a claim to check against a source), **Gap** (a known shortfall against a standard), **Debt** (a known shortcut to repay) |
| Ideas project | `M3LI`, a product-discovery space. Scored by the owners with Reach, Impact, Confidence and Effort. The skill records an idea and never scores it |
| Components | One per repository, named as the repository: `m3l-groundwork`, `m3l-prompt-optimizer`, `m3l-output-governor`, `m3l-mentor`, `m3l-plugins`, `m3l-design`, `m3l-themes`, `m3l-dev` and `.github` |
| Labels | `area:*` (carried over from GitHub) and six `kind:*` values: `roadmap`, `unverified`, `accepted-limit`, `known-issue`, `improvement`, `maintenance`. GitHub's own labels (`enhancement`, `question`, `documentation`) are removed when an item is restyled |
| Due-date reminder | The owners built an automation rule that reminds on a due date. A date only has to be on the item |

## Category to item

| Category | Source | Issue type | Label | Due date |
| --- | --- | --- | --- | --- |
| `roadmap` | ROADMAP `Now`, `Next 12 months` | **Epic** for a goal made of several pieces of work (themes' M3L-50 to M3L-53 are Epics), **Feature** for one new capability (M3L-8), otherwise **Task**. When unsure, Task | `kind:roadmap` | The entry's `revisit:` date, if any |
| `unverified` | ROADMAP `Unverified` | **Verify** | `kind:unverified` | `revisit:` if present, else `checked:` plus 90 days (the `claim-aged` rule). None when never checked |
| `limit` | ROADMAP `Known limits`, SECURITY.md accepted Scorecard findings and `## Accepted` sections | **Gap** | `kind:accepted-limit` | The `revisit:` date, if any |
| `known-issue` | Open GitHub issue of type Bug, Gap or Debt, or a limit with a planned fix | The GitHub issue's own type. A limit with a fix planned stays a Gap | `kind:known-issue` | None |
| `revisit` | Any entry with `revisit:` | No type of its own: it is the due date on the item above | no label | The `revisit:` date |
| `improvement` | No document: an owner's request or an accepted issue that no roadmap lists | **Feature** or **Task** | `kind:improvement` | None |
| `maintenance` | No document: upkeep of what exists (docs back in step with code, pins, retests, removing an expired entry) | **Task** or **Debt** | `kind:maintenance` | The date it falls due, if any |

Every item carries at least one `kind:` label. When the source states no
category (a GitHub issue, an internal item), choose the one that fits best, and
never leave an item without. A **Story** under a roadmap Epic carries
`kind:roadmap`. An item can be in two categories: a limit with a fix planned is
`limit` and `known-issue`. Create one item, with both labels. The vocabulary and
its meaning are in `work-items.md`, "Labels": add a value there first.

Set the **component** to the repository name, the **summary** to the entry's
title written by the summary rule in `work-items.md` (sentence case, at most 80
characters, no type or repository prefix, an imperative for a work type and a
statement for a Bug, Gap or Verify), and leave the assignee to the component lead.

The skill never creates a **Story** or **Sub-task** from a document: they exist
to split work that is already tracked. When the owner asks for one, set its
parent, and refuse to create it without one. An Epic never gets a parent.

## Identity: how an item is found again

The first line of the description holds the identity, so a re-run can search for
it. Use one line per source:

| Source | First line of the description |
| --- | --- |
| A GitHub issue | `Moved from GitHub: https://github.com/monte3l/REPO/issues/N (REPO #N).` The migration already used this form |
| A ROADMAP entry | `Tracked from: REPO ROADMAP.md, SECTION, ID.` where ID is the `id` the command prints, such as `now/ship-the-theme` |
| A SECURITY.md item | `Tracked from: REPO SECURITY.md, ID.` such as `scorecard/fuzzing` |
| Work that began in the tracker | `Raised internally: ORIGIN.` where ORIGIN is a pull request review, a parent Epic's plan or an audit, in a few words. There is no document to search for, so the key is the only handle |

Existing items do not always share their ROADMAP entry's title (a ROADMAP's
"Contrast gate" is M3L-52, "Contrast gate for the theme colours"), so a key beats
a title every time, and a title alone is never a match.

To look for one, search the project with JQL, for example
`project = M3L AND component = "m3l-themes" AND description ~ "scorecard/fuzzing"`.
Text search matches words, not exact strings, so treat a hit as a candidate and
read its first line before calling it the same item. For a ROADMAP entry that
already names `tracker: M3L-n`, read that key directly and skip the search.

## Reading and writing

| Action | Atlassian MCP call |
| --- | --- |
| Search | `searchJiraIssuesUsingJql` (use `maxResults` and `fields`, since a full project is large) |
| Read one item back | `getJiraIssue` |
| Components, issue types | `executeRead` with `listJiraProjectComponents`, `listJiraProjectIssueTypesMetadata` |
| Create | `createJiraIssue` with `projectKey`, `issueTypeName`, `summary`, `description`, `components`, `labels` and the due date |
| Comment on a Jira item | `addOrEditJiraIssueComment` |
| Move to Done | `transitionJiraIssue`, only with the owner's yes |

If a call shows a field or issue type the site does not accept, read the project's
metadata with `getJiraIssueTypeMetaWithFields` and adapt, instead of retrying the
same input.
