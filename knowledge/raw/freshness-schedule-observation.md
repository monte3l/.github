---
url: https://github.com/monte3l/.github/actions/runs/46466424032
accessed: 2026-11-30
---

# The freshness workflow's first scheduled run

**Source:** https://github.com/monte3l/.github/actions/runs/46466424032 · **Kind:** observation · **Accessed:** 2026-11-30

## What it says

Checked on 2026-11-30 with `gh run list --workflow freshness.yml`.

- The run 46466424032 has the event `schedule`, was created at 16:50 UTC and concluded `success`. The cron is `15 5 * * 1`, so it started about eleven and a half hours after its slot.
- The only earlier runs are the two `workflow_dispatch` runs of 2026-11-25 (a failure, then a success), described in [the probe observation](freshness-probe-observation.md).

## Caveats

- This is one scheduled run. It shows that GitHub does fire the schedule, not that it fires on time every week.
- The 2026-11-23 schedule still has no run. Nothing read so far explains the miss or the delay of 2026-11-30, and no GitHub document was found that does.
- The run page was not opened: only the event, time and conclusion from the run list were read. What each job did inside the run was not checked.
