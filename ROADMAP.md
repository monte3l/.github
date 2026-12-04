---
reviewed: 2026-11-20
---

# Roadmap

What this repository intends to do, and not do, over roughly the next year. It lists what is still ahead. What has shipped is in the git history. Work that can be closed is a GitHub issue, linked from here. What stays true until something changes is written here, so it survives outside any one tool. The rule for which goes where is [Tracking work](blueprint/tracking.md).

## Now

- **Keep the standard current.** The scheduled checks report and a person decides: `freshness.yml` (pinned tools, upstream policies, the knowledge wiki, stale workflow copies, each roadmap against its issues), `org-audit.yml` and `template-sync.yml`. A finding never blocks a merge. (ongoing: true)

## Next 12 months

- **Put the Claude Code sandbox behind the managed settings.** The console policy matches Bash command text, so it does not stop `bash -c '...'` or an absolute path, and it is a client-side control on a machine without admin rights. The sandbox closes the first gap, for the paths and hosts the policy lists. It runs on the client too, so the second gap stays. The strict stage, which removes the retry outside the sandbox, follows a trial of the soft one. See [Claude Code managed settings](blueprint/README.md#claude-code-managed-settings). There is no date for the strict stage. (tracker: M3L-45)
## Known limits

- **The script cannot set what needs an organization owner.** That is secrets, GitHub App installations, code scanning default setup, and organization policy (default repository permission, secret visibility, allowed actions). See [Not covered](blueprint/README.md#not-covered). (tracker: M3L-119)
- **The weekly checks publish counts only.** This repository is public, so per-repository drift is never in an issue, a summary, a log or an artifact. The detail needs a local run of `bin/org-audit.sh`. (tracker: M3L-120)
- **Scorecard's check list can change under a stable name.** A check's behaviour can change without its name or risk level changing, which the upstream watcher cannot see. See [Pinned tools and upstream policies](knowledge/wiki/pin-and-policy-freshness.md). (tracker: M3L-121)
- **Some harness hardening items are deferred by owner decision.** None is breakage. They are listed with the reason each was deferred in `docs/research/harness-refresh.md`, under "Deferred", which is the one place to count them. (tracker: M3L-122)
- **A custom copy of a workflow is never refreshed.** The template sync updates only a copy that strictly matches an older template version, so one that was changed on purpose is left alone and is not reported as stale. See [Keeping copied workflows current](knowledge/wiki/template-sync-options.md). (tracker: M3L-123)

## Unverified

Each wiki page under `knowledge/wiki/` ends with what it could not verify, with the date it was last reviewed, and the harness tracker keeps its own list. The open ones that matter:

- **Whether a custom property value can be set on the Free plan.** Defining a property works there (a schema request answered 200 on 2026-11-25). Setting a value was not tried. See [The weekly org audit](knowledge/wiki/org-audit-decisions.md). (checked: 2026-11-25) (tracker: M3L-35)
- **Whether Copilot's suggested custom property values work.** The Copilot feature was not tried. See [The weekly org audit](knowledge/wiki/org-audit-decisions.md). (checked: 2026-11-25) (tracker: M3L-160)
- **Whether any provider reads `llms.txt`.** None is confirmed. See [LLM wiki, llms.txt and RAG](knowledge/wiki/llm-wiki-and-llms-txt.md). (checked: 2026-11-19) (tracker: M3L-36)
- **Whether the dependency-review action fails when its `config-file` is missing.** All seven repositories run it with a non-empty `allow-dependencies-licenses` list in hyphen form, and their runs succeed (checked on 2026-11-30). A missing file was read from the action's source and not run. See [Keeping copied workflows current](knowledge/wiki/template-sync-options.md). (checked: 2026-11-30) (tracker: M3L-37)
- **Whether the dependency-review action ignores a `config-file` with no `allow-dependencies-licenses` key.** It was read from the action's source and not run. See [Keeping copied workflows current](knowledge/wiki/template-sync-options.md). (checked: 2026-11-30) (tracker: M3L-161)
- **Whether the dependency-review action accepts an empty `allow-dependencies-licenses` list.** It was read from the action's source and not run. See [Keeping copied workflows current](knowledge/wiki/template-sync-options.md). (checked: 2026-11-30) (tracker: M3L-162)
- **Whether NotebookEdit input uses `notebook_path`.** The permissions docs name it, and the hooks docs give no payload, so one logged payload would close it. See `docs/research/harness-refresh.md`. (checked: 2026-11-28) (tracker: M3L-38)

## What this project will not do

- **Block a merge on a finding.** A scheduled finding is a report, and a person decides. Never bump a `reviewed` date to clear one.
- **Publish per-repository drift.** Which repository lacks which protection tells an outsider where to aim, so the public output is counts.
- **Apply what GitHub never inherits on a repository's behalf.** `LICENSE`, `CODEOWNERS` and `dependabot.yml` stay each repository's own. The script reports a missing one and never writes it.
- **Take a live dependency on m3l-design.** The design system is copied from a published release, on purpose.
- **Put anything private in the knowledge wiki.** The repository is public.
