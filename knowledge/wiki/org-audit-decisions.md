---
reviewed: 2026-11-25
sources:
  - raw/ossf-allstar.md
  - raw/github-safe-settings.md
  - raw/ossf-scorecard-monitor.md
  - raw/github-rulesets-plans.md
  - raw/github-app-permissions.md
  - raw/github-api-visibility-observation.md
  - raw/github-custom-properties-guide.md
  - raw/github-custom-properties-rest.md
  - raw/github-custom-properties-observation.md
---

# The weekly org audit: why it is built this way

**Status:** Decision · **Reviewed:** 2026-11-25

Every Monday `org-audit.yml` runs the read-only baseline check over every repository and keeps one issue, **Org baseline drift**. It uses a read-only GitHub App token, and because this repository is public it publishes **counts only**. A person reads the detail locally with `bin/org-audit.sh`.

## Why a script and not a tool

The settings the baseline checks (rulesets, merge settings, Actions policy, labels, security features, required files) are already data in `blueprint/`. What was missing was a schedule and somewhere to report.

| Option | What it would add | Why not |
| --- | --- | --- |
| [OpenSSF Allstar](../raw/ossf-allstar.md) | Enforcement of branch protection, SECURITY.md and similar | Its list of ten policies names no rulesets, merge settings, labels or REUSE, and the hosted app is reported as retired, so it would have to be self-hosted |
| [safe-settings](../raw/github-safe-settings.md) | Policy as code with drift reversion | It is built to apply settings (it can dry-run on pull requests and revert drift), its page describes no read-only audit mode, and it has to be run as an App or a scheduled Action |
| [scorecard-monitor](../raw/ossf-scorecard-monitor.md) | Score aggregation | The latest release was still a beta from 2024-06-27 when read on 2026-11-25 |
| Organization rulesets | Central enforcement | [Needs the Team plan](../raw/github-rulesets-plans.md): the organization is on Free and the API answered 403 |

## What it publishes, and why

A public issue, job summary, log or artifact is readable by anyone, and a list of which repository lacks which protection tells an outsider where to aim. So the scheduled run publishes only how many repositories differ and by how many items. The workflow takes no inputs, because a dispatch input shows on the public run page and a step's `env:` value shows in the public log. That reasoning came from a review of the workflow and was not checked against GitHub's documentation.

## What it cannot see

A read-only caller is not shown every field. [Measured on 2026-11-19](../raw/github-api-visibility-observation.md): with no token the five merge settings come back null and a ruleset's bypass actors are left out. The baseline therefore skips them under the App token, and only a local admin run checks the merge settings and who may bypass the rulesets.

The job summary prints a skipped-items count. On the first clean run it was 32: 4 items that do not apply anywhere, 7 that only an admin token can run (one per repository, consistent with the installation-listing check that [accepts a user token only](../raw/github-app-permissions.md)), and 21 blind spots (three per repository). A change in that number without a reason means the audit's view changed.

## The false positive, and the lesson

The first scheduled run opened an issue saying all 7 repositories differ by 21 items. An admin token found none. The first theory, that a failed read of the three security features was being read as "feature off", fitted the arithmetic (three per repository) but was wrong: one of those endpoints answers without any token. A local run as the App showed the real items, and the cause was the fields a read-only caller is not shown.

The lesson is to get the real item names before fixing. They cannot come from the public run, so a helper that mints an App token locally makes that possible. A read that fails for a reason other than "off" must also never be reported as drift: a 404 is read as off, a 403 is a skip, and anything else is a failed call.

## Custom properties on the Free plan

**One probe defined an organization custom property on the Free plan.** On 2026-11-25 `PUT /orgs/monte3l/properties/schema/zz-plan-probe` answered 200, and the property was deleted again ([the observation](../raw/github-custom-properties-observation.md)). Reading the schema had already worked the day before.

GitHub's own pages state no plan rule. [The guide](../raw/github-custom-properties-guide.md), as summarized, names a plan only for Copilot's suggested values, and [the REST page](../raw/github-custom-properties-rest.md), read the same way, asks an organization administrator or the `custom_properties_org_definitions_manager` permission to define properties and states no plan. So the answer rests on the observation, and a later plan change would not show in the docs.

This does not change the decision above. Custom properties would be a way to tag repositories (for example by kind), not a way to enforce or audit settings, and the audit stays a script.

## Open questions

- What the installation token is shown for each individual field was not measured. The match is indirect. [GitHub's page](../raw/github-api-visibility-observation.md) says that viewing merge-related settings needs the `contents:read` and `contents:write` permissions, which may be the reason, but that was not tested.
- Setting a custom property value on a repository, and the Copilot suggestions feature, were not tried. Only defining a property was.
