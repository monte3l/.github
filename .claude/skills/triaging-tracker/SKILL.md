---
name: triaging-tracker
description: >-
  Keeps the private Jira tracker (M3L for work, M3LI for ideas) in step with the
  organization's public documents. Two jobs: intake, which turns a GitHub issue
  labelled `accepted` or a Discussion idea into a Jira item and comments only its
  key back; and sync, which lists every unverified claim, revisit date, accepted
  limit, known issue and roadmap entry across the registered repositories, finds
  which are not in Jira yet and, after approval, creates them and opens one pull
  request per repository to add the `tracker:` keys. Use for /triaging-tracker,
  "triage this issue", "mirror this into Jira", "what is not tracked yet",
  "sync the roadmaps with Jira", "track the unverified items", "which accepted
  limits have no Jira item", or after an owner labels an issue `accepted`. Owner
  run, through the Atlassian MCP. Dry run by default: it creates nothing until the
  owner approves the list.
---

The public documents say what is planned, unverified, limited or broken. The
private tracker says who does what and when. This skill joins them with one key
per item, so a date that runs out is a Jira due date an owner is reminded of, and
a public file never carries anything but the key. The policy is
[`blueprint/tracking.md`](../../../blueprint/tracking.md), "Public intake and
internal planning": read it when a rule below is unclear.

> [!WARNING]
> `monte3l/.github` and every repository this touches are public. Nothing from
> Jira goes the other way: no title, date, note, assignee or status in an issue,
> a Discussion, a pull request, a commit or a roadmap line. A comment on a
> GitHub issue holds the Jira key and nothing else. Anything the skill prints for
> the public side (a pull request body, a commit message) says how many, never
> which.

## Rules that hold in every run

- **Dry run first.** List what is missing, and wait for the owner to approve the
  list before creating, editing or commenting on anything.
- **Ask before closing, deleting or disabling.** Closing a GitHub issue or moving
  a Jira item to Done is the owner's call, item by item.
- **Never auto-merge.** A pull request is opened and left for review.
- **Match by key, never by guess.** An item is already tracked if a ROADMAP entry
  names it in `tracker:`, or if a Jira item holds its identity (see
  [`references/jira-mapping.md`](references/jira-mapping.md)). A title that merely
  looks alike is shown to the owner as a candidate, never merged silently.
- **Jira is reached through the Atlassian MCP** (`monte3l.atlassian.net` works as
  the cloud id). There is no token in CI and none to create.

## Flow A: intake

Use it when the owner names an issue or Discussion, or asks for what is labelled
`accepted` and has no key yet.

1. **Find the candidates.** An issue: `gh issue list --label accepted --state
   open --repo monte3l/REPO --json number,title,url,comments`. A Discussion: the
   Ideas category of `monte3l/.github`. Skip one whose comments already hold a
   Jira key (`M3L-` or `M3LI-` followed by digits).
2. **Show the plan** per candidate: the project (M3L for an issue, M3LI for an
   idea), the issue type, the component (the repository name, `.github` for the
   organization) and a due date only if there is a date to look at it again.
3. **After approval, create the item.** Start its description with the line
   `Moved from GitHub: <url> (<repo> #<n>).` so a later run recognises it. An idea
   in M3LI is not scored here: the owners score it in the product-discovery space.
4. **Comment the key on the GitHub issue or Discussion**, and nothing else. For an
   idea, the answer to the Discussion says in one sentence that it is recorded.
5. **When the work merges,** offer to close the issue as completed and move the
   item to Done. Do neither without the owner's yes for that item.

## Flow B: sync the documents

Use it for "what is not tracked", a periodic check, or after a ROADMAP changed.

1. **Read the documents.** Run, from the repository root:

   ```
   node bin/tracker-entries.mjs [--repos a,b]
   ```

   It prints JSON: for each registered repository, its `missing` files and its
   `items`. An item has an `id`, a `title`, `categories` (`roadmap`, `unverified`,
   `limit`, `known-issue`, `revisit`), a `due` date, the `trackers` keys its
   ROADMAP entry already names and the `issues` it links. It needs `gh` with
   network access, and it refuses to run in a workflow because it prints titles.
   A nonzero exit means a repository could not be read: stop and say so, since an
   empty list would read as "nothing to track". If `gh` itself cannot reach GitHub
   (a sandbox or network error), the GitHub MCP can read the same three things:
   the ROADMAP, the SECURITY.md and the open issues. Then apply the rules in
   `bin/lib/tracker-entries.mjs` by hand, read every file in full, and say in the
   report that the ids were derived by hand and not printed by the command, so the
   owner knows to check them.
2. **Split the items.** Tracked: the entry names a key, and that key exists in
   Jira. Untracked: no key, and no Jira item holds the identity (search the
   project, see the reference). A named key that does not exist in Jira is a
   finding of its own: report it, do not create a replacement. An item in another
   component that looks like the same limit (several repositories accept the same
   Scorecard check) is not a match: list it as a candidate with its key, say it
   sits under a different component or carries a different date, and ask whether
   to link it or create a new item. Never reuse it silently.
3. **Report per repository** as a table: category, title, what is missing (a key,
   a due date, both) and the issue type it would get. Put the totals first. Say
   which repositories had no ROADMAP or SECURITY.md.
4. **Ask which to create.** The owner approves all, some or none. Nothing is
   created before that answer.
5. **Create the approved items** in M3L with the mapping in
   [`references/jira-mapping.md`](references/jira-mapping.md): the type, the
   repository as component, the category label, the due date, and a first
   description line that holds the identity. Read each item back and check the
   key, the component and the due date before reporting it done.
6. **Write the keys back,** only for items that came from a ROADMAP. Per
   repository: `bin/wt.sh REPO tracker-keys`, add `tracker: M3L-n` to each entry
   (a comma list when there are several), keep the file otherwise unchanged, run
   `node bin/lib/roadmap.mjs < ROADMAP.md` to check it still parses, then commit
   with `git commit -s` and open a pull request. Commit bodies keep every line
   under 100 characters. The commit message and the pull request body give a
   count ("adds 3 tracker keys") and never a title. SECURITY.md has no tracker
   field, so an accepted limit from there is found again by its identity line.
7. **Report the result:** how many items were created, how many keys written back
   and which pull requests were opened.

> [!NOTE]
> A `revisit:` date on an entry that names a `tracker:` key is not read by the
> roadmap check any more: the date lives on the Jira item as its due date. So set
> the due date before the key goes into the file, or the date is lost to both.

## What this does not track

A suspected vulnerability (private report, never an issue), the `freshness`
issues scheduled checks open, decisions in `docs/decisions/`, the `What this
project will not do` list, and the rotation dates and licence renewals in a
SECURITY.md `Secrets` table (the Confluence Secrets register owns those, with the
owner's reminders). Say so if the owner asks for one of them, and point to where
it lives.

## When something is unclear

- **A known-issue source is missing.** No repository has a "Known issues"
  heading. Known issues here are open GitHub issues of type Bug, Gap or Debt, and
  `Known limits` entries with a fix planned. Most open issues were already moved
  to Jira in the migration: their items start with `Moved from GitHub:`, so match
  on that before creating anything.
- **Jira disagrees with a document** (a key points at a closed item, a due date
  differs). Report it and ask which is right; do not overwrite either.
- **The Atlassian MCP fails.** Retry once, then stop and report: a half-created
  list is worse than none.
