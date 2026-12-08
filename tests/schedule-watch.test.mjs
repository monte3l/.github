// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// The rules of bin/schedule-watch.mjs (bin/lib/schedule-watch.mjs): the cron reader, the last fire time, and
// when a scheduled workflow counts as missed. The real case is the Monday template sync that GitHub never
// ran on 2026-12-07 (tracker: M3L-222).
// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { cronsIn, judge, parseCron, previousFire } from "../bin/lib/schedule-watch.mjs";

const root = path.join(import.meta.dirname, "..");
const at = (iso) => new Date(iso);
const fire = (expression, before) => previousFire(parseCron(expression), at(before))?.toISOString();

test("the last fire time of the crons this repository uses", () => {
  assert.equal(fire("15 6 * * 1", "2026-12-08T14:00:00Z"), "2026-12-07T06:15:00.000Z", "Mondays 06:15");
  assert.equal(fire("15 6 * * 1", "2026-12-07T06:14:00Z"), "2026-11-30T06:15:00.000Z", "a minute early is last week");
  assert.equal(fire("30 5 * * *", "2026-12-08T05:30:00Z"), "2026-12-08T05:30:00.000Z", "the minute itself counts");
  assert.equal(fire("50 9 * * *", "2026-12-08T09:49:59Z"), "2026-12-07T09:50:00.000Z");
});

test("lists, ranges, steps and Sunday as 0 or 7", () => {
  assert.equal(fire("*/15 * * * *", "2026-12-08T10:07:00Z"), "2026-12-08T10:00:00.000Z");
  assert.equal(fire("0 9-17/4 * * *", "2026-12-08T16:00:00Z"), "2026-12-08T13:00:00.000Z");
  assert.equal(fire("0 0 * * 0", "2026-12-08T00:00:00Z"), "2026-12-06T00:00:00.000Z", "2026-12-06 is a Sunday");
  assert.equal(fire("0 0 * * 7", "2026-12-08T00:00:00Z"), "2026-12-06T00:00:00.000Z");
  assert.equal(fire("0 12 1,15 * *", "2026-12-08T00:00:00Z"), "2026-12-01T12:00:00.000Z");
});

test("both day fields restricted means either day fires, as in standard cron", () => {
  // The 15th, or any Monday: 2026-12-07 is a Monday, before the 15th.
  assert.equal(fire("0 0 15 * 1", "2026-12-08T00:00:00Z"), "2026-12-07T00:00:00.000Z");
});

test("a cron it cannot read is an error, never a silent pass", () => {
  for (const bad of ["15 6 * *", "61 6 * * 1", "15 6 * * MON", "0 0 * * 8", "a b c d e"]) {
    assert.throws(() => parseCron(bad), undefined, bad);
  }
});

test("the reader finds the crons under on.schedule and nothing else", () => {
  const text = [
    "on:",
    "  schedule:",
    "    # Monday",
    '    - cron: "15 6 * * 1"',
    "    - cron: '0 12 * * *' # noon",
    "  workflow_dispatch: {}",
    "jobs:",
    "  x:",
    "    steps:",
    '      - run: echo "- cron: 1 2 3 4 5"',
  ].join("\n");
  assert.deepEqual(cronsIn(text), ["15 6 * * 1", "0 12 * * *"]);
});

test("every cron in this repository's workflows can be read", () => {
  const dir = path.join(root, ".github", "workflows");
  const crons = readdirSync(dir).flatMap((name) => cronsIn(readFileSync(path.join(dir, name), "utf8")));
  assert.ok(crons.length >= 5, `only ${crons.length} crons found`);
  for (const expression of crons) assert.doesNotThrow(() => parseCron(expression), expression);
  assert.ok(crons.includes("50 9 * * *"), "the watch itself is scheduled");
});

const templateSync = { file: "template-sync.yml", crons: ["15 6 * * 1"], state: "active", createdAt: "2026-11-20T00:00:00Z" };

test("the 2026-12-07 template sync that never ran is reported the next day", () => {
  const finding = judge({ ...templateSync, lastScheduledRun: "2026-11-30T19:10:45Z" }, at("2026-12-08T09:50:00Z"));
  assert.deepEqual(finding, { file: "template-sync.yml", kind: "MISSED", detail: "expected 2026-12-07T06:15Z" });
});

test("a late run is not a miss, and a fire time within the grace period is not judged yet", () => {
  // 2026-11-30's run started 13 hours late: that run counts.
  assert.equal(judge({ ...templateSync, lastScheduledRun: "2026-11-30T19:10:45Z" }, at("2026-12-01T09:50:00Z")), null);
  // Monday 06:15 has not been a day ago yet on Monday evening: the last judged fire is the week before.
  assert.equal(judge({ ...templateSync, lastScheduledRun: "2026-11-30T19:10:45Z" }, at("2026-12-07T20:00:00Z")), null);
});

test("a disabled workflow is reported, and a new one is not judged before its first fire", () => {
  assert.deepEqual(judge({ ...templateSync, state: "disabled_inactivity", lastScheduledRun: null }, at("2026-12-08T09:50:00Z")), {
    file: "template-sync.yml",
    kind: "DISABLED",
    detail: "disabled_inactivity",
  });
  assert.equal(judge({ ...templateSync, createdAt: "2026-12-07T12:00:00Z", lastScheduledRun: null }, at("2026-12-08T09:50:00Z")), null);
  assert.equal(judge({ ...templateSync, crons: [] }, at("2026-12-08T09:50:00Z")), null, "no schedule, nothing to judge");
});

test("with several crons, the latest passed one is the one judged", () => {
  const w = { ...templateSync, crons: ["15 6 * * 1", "0 3 * * *"] };
  assert.equal(judge({ ...w, lastScheduledRun: "2026-12-07T06:20:00Z" }, at("2026-12-08T09:50:00Z")), null);
  assert.equal(judge({ ...w, lastScheduledRun: "2026-12-07T03:05:00Z" }, at("2026-12-08T09:50:00Z"))?.detail, "expected 2026-12-07T06:15Z");
  assert.equal(judge({ ...w, lastScheduledRun: "2026-12-06T03:05:00Z" }, at("2026-12-08T09:50:00Z"))?.detail, "expected 2026-12-07T06:15Z");
});
