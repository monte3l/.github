// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// The rules behind bin/schedule-watch.mjs: read the `cron:` lines of a workflow, work out when GitHub
// should last have fired each one, and decide whether a scheduled run is missing. GitHub can delay a
// `schedule` event under load and can drop it ("Events that trigger workflows", schedule), and a dropped
// event leaves no failed run behind, so nothing else notices (tracker: M3L-222). All times are UTC, as in
// GitHub's cron.

const FIELDS = [
  { name: "minute", min: 0, max: 59 },
  { name: "hour", min: 0, max: 23 },
  { name: "day of month", min: 1, max: 31 },
  { name: "month", min: 1, max: 12 },
  { name: "day of week", min: 0, max: 7 }, // 7 is Sunday too
];

/** One cron field as a set of numbers. Supports `*`, `n`, `a-b`, lists and `/step`; day of week 7 is Sunday. */
function parseField(text, { name, min, max }) {
  const values = new Set();
  for (const part of text.split(",")) {
    const match = part.match(/^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/);
    if (!match) throw new Error(`cannot read the ${name} field "${text}"`);
    const [, range, stepText] = match;
    const step = stepText ? Number(stepText) : 1;
    let [from, to] = range === "*" ? [min, max] : range.split("-").map(Number);
    if (to === undefined) to = stepText ? max : from;
    if (step < 1 || from < min || to > max || from > to) throw new Error(`the ${name} field "${text}" is out of range`);
    for (let value = from; value <= to; value += step) values.add(value);
  }
  if (name === "day of week" && values.delete(7)) values.add(0);
  return values;
}

/** A five-field cron expression, as GitHub reads it. */
export function parseCron(expression) {
  const parts = expression.trim().split(/\s+/);
  if (parts.length !== 5) throw new Error(`"${expression}" does not have five fields`);
  const [minute, hour, dayOfMonth, month, dayOfWeek] = parts.map((part, i) => parseField(part, FIELDS[i]));
  return {
    minute,
    hour,
    dayOfMonth,
    month,
    dayOfWeek,
    // Standard cron: when both day fields are restricted, a day matching either one fires.
    domRestricted: parts[2] !== "*",
    dowRestricted: parts[4] !== "*",
  };
}

function matches(cron, date) {
  if (!cron.minute.has(date.getUTCMinutes()) || !cron.hour.has(date.getUTCHours())) return false;
  if (!cron.month.has(date.getUTCMonth() + 1)) return false;
  const dom = cron.dayOfMonth.has(date.getUTCDate());
  const dow = cron.dayOfWeek.has(date.getUTCDay());
  if (cron.domRestricted && cron.dowRestricted) return dom || dow;
  return dom && dow;
}

/** The latest time at or before `before` when `cron` fires, looking back at most `days` days; null if none. */
export function previousFire(cron, before, days = 32) {
  const t = new Date(before);
  t.setUTCSeconds(0, 0);
  for (let i = 0; i <= days * 24 * 60; i++) {
    if (matches(cron, t)) return new Date(t);
    t.setUTCMinutes(t.getUTCMinutes() - 1);
  }
  return null;
}

/** The cron expressions under `on.schedule` in a workflow's text. */
export function cronsIn(text) {
  const crons = [];
  let inSchedule = false;
  let scheduleIndent = -1;
  for (const line of text.split("\n")) {
    if (/^\s*(#|$)/.test(line)) continue;
    const indent = line.match(/^\s*/)[0].length;
    if (/^\s*schedule:\s*(#.*)?$/.test(line)) {
      inSchedule = true;
      scheduleIndent = indent;
      continue;
    }
    if (inSchedule && indent <= scheduleIndent) inSchedule = false;
    if (!inSchedule) continue;
    const match = line.match(/^\s*-\s*cron:\s*["']([^"']+)["']/);
    if (match) crons.push(match[1]);
  }
  return crons;
}

/**
 * The finding for one workflow, or null when it is fine.
 * - `state`: the workflow's state from the API; anything but `active` stops every scheduled run.
 * - `createdAt`: when the workflow was added; a fire time before that is not a miss.
 * - `lastScheduledRun`: the creation time of the newest run with event `schedule`, or null.
 * - `graceHours`: how late a run may start before it counts as missed. GitHub only promises a delay, and in
 *   early December 2026 daily schedules here started 9 to 14 hours late, so the default is a day. A run that
 *   is late but comes is not a finding; a run that never comes is.
 */
export function judge({ file, crons, state, createdAt, lastScheduledRun }, now, graceHours = 24) {
  if (crons.length === 0) return null;
  if (state !== "active") return { file, kind: "DISABLED", detail: state };
  const cutoff = new Date(now.getTime() - graceHours * 3600 * 1000);
  const expected = crons
    .map((expression) => previousFire(parseCron(expression), cutoff))
    .filter(Boolean)
    .sort((a, b) => b - a)[0];
  if (!expected || (createdAt && new Date(createdAt) > expected)) return null;
  if (lastScheduledRun && new Date(lastScheduledRun) >= expected) return null;
  return { file, kind: "MISSED", detail: `expected ${expected.toISOString().slice(0, 16)}Z` };
}
