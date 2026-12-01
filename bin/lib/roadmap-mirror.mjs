// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

/**
 * Which ROADMAP entries `bin/project-sync.mjs` mirrors into the org Project, and
 * how each is written there. Pure: it reads nothing and calls nothing.
 *
 * An entry that links an issue is not mirrored: the issue is already an item on
 * the Project, and a second item for the same work would drift from it. What is
 * left is what the Project would otherwise never show: a limit, an unverified
 * claim, a non-goal, a plan that has no issue yet, a standing duty.
 *
 * The mirror is read-only in spirit: the ROADMAP stays the source, and the item
 * says so and links it (blueprint/tracking.md, "Milestones and the org Project").
 */
import { roadmapEntries } from "./roadmap.mjs";
import { STALE_DAYS } from "./roadmap-parity.mjs";

/** @param {string} iso YYYY-MM-DD @param {number} days @returns {string} */
export function addDays(iso, days) {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * When the entry should next be looked at: its `revisit:` date, or for an
 * Unverified claim the day it would go stale (`checked:` plus the parity check's
 * limit). Null when nothing says.
 * @param {{ section: string, checked: string | null, revisit: string | null }} entry
 * @param {number} staleDays
 * @returns {string | null}
 */
export function dueDate(entry, staleDays = STALE_DAYS) {
  if (entry.revisit !== null) return entry.revisit;
  if (entry.section === "Unverified" && entry.checked !== null) return addDays(entry.checked, staleDays);
  return null;
}

/**
 * @typedef {object} Mirrored
 * @property {string} source the Source field, and the item's identity: the file's URL with the entry's id as the fragment
 * @property {string} file the file's URL, for the item's text
 * @property {string} title `repo: entry title`
 * @property {string} section the Section field, one of the ROADMAP's five
 * @property {string | null} due the Due field, or null
 */

/**
 * @param {object} input
 * @param {string} input.owner
 * @param {string} input.repo
 * @param {string} input.path where the ROADMAP is in the repository
 * @param {string} input.text the ROADMAP
 * @param {number} [input.staleDays]
 * @returns {Mirrored[]}
 */
export function mirrorEntries({ owner, repo, path, text, staleDays = STALE_DAYS }) {
  const file = `https://github.com/${owner}/${repo}/blob/main/${path}`;
  return roadmapEntries(text)
    // An entry that links an issue is already an item, and one that names a tracker item is already followed in the tracker.
    .filter((entry) => entry.issues.length === 0 && entry.trackers.length === 0)
    .map((entry) => ({ source: `${file}#${entry.id}`, file, title: `${repo}: ${entry.title}`, section: entry.section, due: dueDate(entry, staleDays) }));
}
