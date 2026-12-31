---
reviewed: 2026-11-19
sources:
  - raw/dependabot-options-reference.md
  - raw/dependabot-actions-sha-update.md
  - raw/renovate-custom-managers.md
  - raw/ossf-scorecard-checks.md
  - raw/ossf-scorecard-releases.md
  - raw/ossf-best-practices-criteria.md
  - raw/ossf-security-baseline-releases.md
  - raw/reuse-spec-changelog.md
  - raw/claude-cookbooks-registry.md
  - raw/freshness-probe-observation.md
  - raw/freshness-schedule-observation.md
---

# Keeping pinned tools and upstream policies current

**Status:** Decision · **Reviewed:** 2026-11-19

Two kinds of value go stale without anything noticing. Tool versions pinned by hand, such as the Betterleaks version, the actionlint image and the zizmor version, are not read by Dependabot. Sources other people own, such as the OpenSSF Scorecard checks the standard follows and the recipes Anthropic publishes, change on someone else's schedule. A weekly job in `freshness.yml` watches each and keeps one issue per concern.

## Hand-pinned versions

[Dependabot](../raw/dependabot-options-reference.md) updates `uses:` references, including reusable workflows. We conclude that it reads no other version string, because no page says it does. Dependabot [moves a SHA pin only when the source repository has a version tag](../raw/dependabot-actions-sha-update.md). `monte3l/.github` has no tags, so the pins of its shared release workflows are moved by hand when `release: workflow pin age` reports them behind. Dependabot also applies a 3-day cooldown by default, and the organization sets 7 days. `blueprint/pins.json` records each hand pin and the files that carry it. `bin/pin-parity.mjs` fails the build when a copy is missed, and `bin/pin-freshness.sh` reports a pin behind the newest release that is at least seven days old, to match the cooldown.

**Why a report and not Renovate.** [Renovate](../raw/renovate-custom-managers.md) can do this with a regex manager and has its own cooldown. It would need a bot with write access to workflow files, and its signed commits (`platformCommit`) need it to run as a GitHub App. A weekly issue and a human pull request avoid both, and Renovate stays an option if the number of pins grows.

## Upstream sources

`blueprint/upstream.json` records the value of each source that a person last reviewed, and `bin/upstream-watch.sh` reports a difference.

| Source | The signal | Why this signal |
| --- | --- | --- |
| [Scorecard checks](../raw/ossf-scorecard-checks.md) | The set of check names and risk levels | The file's last five commits span about a month, so a watcher on the last commit would fire most weeks |
| [Scorecard releases](../raw/ossf-scorecard-releases.md) | The newest release tag | A release can change how a check scores under the same name and risk level, and its notes can list that, as `v5.7.0` did under "Score changes" |
| [OpenSSF Baseline](../raw/ossf-security-baseline-releases.md) | The newest release tag | It publishes tagged releases, though only one GitHub release existed on 2026-11-19 |
| [Best Practices criteria](../raw/ossf-best-practices-criteria.md) | The newest commit under `criteria/` | It has no versioned releases, only SBOM artefacts that would fire a release watcher on noise. The eight newest commits to the directory on 2026-11-19 ran from 2025-12-12 to 2026-09-03 |
| [REUSE specification](../raw/reuse-spec-changelog.md) | The newest released changelog heading | There are no releases or tags, and the old redirect is gone |
| [Claude cookbooks](../raw/claude-cookbooks-registry.md) | The newest commit that touches `registry.yaml` | It has no GitHub releases. From 2026-09-29 to 2026-12-29, 9 of the repository's 13 commits touched the file |

The cookbooks are not a policy, and the standard does not have to follow them. They are watched because the organization's Claude Code guidance, and work that builds on a recipe, can age against them.

To review a change: read it, update what the entry's `affects` names if it should follow, then run `bin/upstream-watch.sh --accept NAME` in the same pull request. Never accept to silence the report.

## Open questions

- The first recorded values are what each source said on the day the watcher was added. They are a starting point and not proof that the standard was checked against them.
- **The check fingerprint has a blind spot, and the release feed now covers it.** A check's behaviour can change without its name or risk level changing. Scorecard `v5.7.0` made actions pinned to a tag of an immutable release count as pinned, and an immutable release count as signed, with no check renamed or re-rated ([the release](../raw/ossf-scorecard-releases.md)). The newest release is now watched too. The release a person last reviewed is the `reviewed` value in [`blueprint/upstream.json`](../../blueprint/upstream.json), and a newer one is reported until its score changes are read. A change between releases is still only seen when it ships.
- **The issue path is proven, and the schedule has fired once.** Nothing had been stale, so the watchers never had a finding to report. On 2026-11-25 two manual runs of `freshness.yml` with `probe` on opened a throwaway issue through the same `bin/lib/upsert-issue.sh` call: the first run opened one with its labels and the Gap type, and the second run opened one, found it again as unchanged and closed it ([the run](../raw/freshness-probe-observation.md)). The first run also opened a second issue and stopped, and both were closed by hand ([the run](../raw/freshness-probe-observation.md)). The second call came 5 seconds after the first one and did not find the first issue ([the run](../raw/freshness-probe-observation.md)). The card infers that the list lags behind a create and did not confirm it, from one observation of two runs. The probe now waits for the issue to show, and the second run passed. The path that rewrites a body after a change was not run. `freshness.yml` had no run at all before that, and its 2026-11-23 schedule did not fire. Its 2026-11-30 schedule did: one run with the event `schedule` and the result `success`, created at 16:50 UTC, about eleven and a half hours after its 05:15 slot ([the run list](../raw/freshness-schedule-observation.md)). The cause of the 2026-11-23 miss and of the late start is still unknown, and one run does not show that the schedule is on time every week.
- **An edited recipe can go unseen.** The signal is the registry and not the notebooks, so a recipe that changes while its entry does not is not reported. The commit of 2026-12-15 changed two notebooks and did not touch the registry ([the registry](../raw/claude-cookbooks-registry.md)). Watching the whole repository would report it, along with dependency and CI commits.
- A Baseline release can trigger two sources at once, which is accepted noise.
