// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

/**
 * What the private tracker should hold from a repository's public documents,
 * as one list. The `triaging-tracker` skill reads it so that it never parses a
 * document by eye: the ROADMAP comes from `roadmap.mjs` (the one parser), the
 * accepted Scorecard findings and the other `## Accepted` sections come from a
 * SECURITY.md, and the known issues are open GitHub issues of type Bug, Gap or
 * Debt.
 *
 * An item has a `categories` list, because one entry can be in several: a
 * `Known limits` entry with a planned fix is a limit and a known issue, and any
 * entry with a `revisit:` date is also one to revisit.
 *
 * Nothing here is private, but the titles are not counts, so the command that
 * prints them is for a person at a terminal and never for a workflow log.
 * @see blueprint/tracking.md, "Where each kind of item goes" and "Entries"
 */
import { roadmapEntries } from "./roadmap.mjs";

/** How many days an Unverified claim may stay unchecked, the same figure as the `claim-aged` rule. */
export const UNVERIFIED_DAYS = 90;

/** The issue types that are known issues: a problem, a shortfall or a shortcut. */
export const KNOWN_ISSUE_TYPES = ["Bug", "Gap", "Debt"];

/**
 * @typedef {"roadmap" | "unverified" | "limit" | "known-issue" | "revisit"} Category
 * @typedef {{ repo: string | null, number: number }} IssueRef
 * @typedef {{
 *   repo: string,
 *   id: string,
 *   title: string,
 *   categories: Category[],
 *   source: string,
 *   due: string | null,
 *   trackers: string[],
 *   issues: IssueRef[],
 * }} TrackerItem
 */

/** @param {string} text @returns {string} lower-case words joined by hyphens, as the roadmap parser makes an entry id */
export const slug = (text) =>
  text
    .toLowerCase()
    .replace(/`/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** @param {string} date YYYY-MM-DD @param {number} days @returns {string} the date that many days later, in UTC */
export function addDays(date, days) {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

/** The sections that are followed. `What this project will not do` is a list of non-goals, so it is left out. */
const SECTION_CATEGORY = { Now: "roadmap", "Next 12 months": "roadmap", "Known limits": "limit", Unverified: "unverified" };

/**
 * @param {string} text a whole ROADMAP.md
 * @param {string} repo the repository the ROADMAP belongs to
 * @returns {TrackerItem[]}
 */
export function roadmapItems(text, repo) {
  const items = [];
  for (const entry of roadmapEntries(text)) {
    const base = SECTION_CATEGORY[entry.section];
    if (base === undefined) continue;
    /** @type {Category[]} */
    const categories = [base];
    // A limit that links an issue or names a tracker item has a fix planned, so it is a known issue as well.
    if (base === "limit" && (entry.issues.length > 0 || entry.trackers.length > 0)) categories.push("known-issue");
    if (entry.revisit !== null) categories.push("revisit");
    let due = entry.revisit;
    if (due === null && base === "unverified" && entry.checked !== null) due = addDays(entry.checked, UNVERIFIED_DAYS);
    items.push({
      repo,
      id: `${repo}/${entry.id}`,
      title: entry.title,
      categories,
      source: `ROADMAP.md, ${entry.section}`,
      due,
      trackers: entry.trackers,
      issues: entry.issues,
    });
  }
  return items;
}

/** Splits a Markdown table row into trimmed cells, without the outer pipes. */
const cells = (line) =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());

/**
 * The accepted limits of a SECURITY.md: one item per row of the `Accepted
 * OpenSSF Scorecard findings` table, and one per other `## Accepted` heading
 * (`## Accepted risk`, `## Accepted: organization secrets`).
 * @param {string} text a whole SECURITY.md
 * @param {string} repo
 * @returns {TrackerItem[]}
 */
export function securityItems(text, repo) {
  const items = [];
  let fenced = false;
  let inTable = false;
  let header = true;
  for (const line of text.replace(/\r\n/g, "\n").split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    const heading = /^## (\S.*?)\s*$/.exec(line);
    if (heading) {
      inTable = heading[1] === "Accepted OpenSSF Scorecard findings";
      header = true;
      if (!inTable && /^Accepted\b/.test(heading[1])) {
        const title = heading[1].replace(/^Accepted:?\s*/, "") || heading[1];
        items.push({ repo, id: `${repo}/accepted/${slug(title)}`, title, categories: ["limit"], source: "SECURITY.md, accepted section", due: null, trackers: [], issues: [] });
      }
      continue;
    }
    if (!inTable || !line.trim().startsWith("|")) continue;
    if (header) {
      header = false; // the column names
      continue;
    }
    if (/^\|?\s*:?-{2,}/.test(line.trim())) continue; // the separator row
    const [check, score] = cells(line);
    if (!check || /^none( yet)?$/i.test(check)) continue;
    const title = check.replace(/`/g, "");
    items.push({
      repo,
      id: `${repo}/scorecard/${slug(title)}`,
      title: score ? `${title} (score ${score})` : title,
      categories: ["limit"],
      source: "SECURITY.md, accepted Scorecard findings",
      due: null,
      trackers: [],
      issues: [],
    });
  }
  return items;
}

/**
 * @param {{ number: number, title: string, type: string | null }[]} issues the open issues of a repository
 * @param {string} repo
 * @returns {TrackerItem[]} one item per open Bug, Gap or Debt
 */
export function issueItems(issues, repo) {
  return issues
    .filter((issue) => issue.type !== null && KNOWN_ISSUE_TYPES.includes(issue.type))
    .map((issue) => ({
      repo,
      id: `${repo}#${issue.number}`,
      title: issue.title,
      categories: ["known-issue"],
      source: `GitHub issue, type ${issue.type}`,
      due: null,
      trackers: [],
      issues: [{ repo: null, number: issue.number }],
    }));
}
