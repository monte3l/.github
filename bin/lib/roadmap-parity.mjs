// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

/**
 * The rules that compare a repository's ROADMAP with its issues
 * (blueprint/tracking.md, "Entries"). Pure: it reads nothing and calls nothing,
 * so a test can feed it a ROADMAP and a list of issues. `bin/roadmap-parity.mjs`
 * is the command that fetches them.
 *
 * A finding says that two records disagree. It is for a person to look at, and
 * never says which of the two is wrong: a closed issue under **Now** may mean
 * the entry is stale, or that the issue was closed too early.
 */
import { roadmapEntries } from "./roadmap.mjs";

/** Every rule, with the sentence that names it where a person reads a report. */
export const RULES = {
  missing: "the repository has no ROADMAP at its registered path, ROADMAP.md or docs/ROADMAP.md",
  "now-unlinked": "a Now entry links no issue, names no tracker item and is not marked ongoing",
  "link-closed": "an entry whose linked issues are all closed and that names no tracker item",
  "work-unlisted": "an open Feature or Task issue that no Now or Next entry links",
  "claim-undated": "an Unverified entry with no checked date",
  "claim-aged": "an Unverified entry last checked long ago, with no open issue and no tracker item",
  "revisit-passed": "an entry whose revisit date has passed, with no tracker item",
};

/** How many days an Unverified claim may go without a check before `claim-aged` reports it. */
export const STALE_DAYS = 90;

/** The issue types that mean committed work, which the roadmap must show. */
const COMMITTED = new Set(["Feature", "Task"]);
/** Sections whose links are read for closed issues. A non-goal never links work. */
const LINKING = new Set(["Now", "Next 12 months", "Known limits", "Unverified"]);
const PLANNED = new Set(["Now", "Next 12 months"]);

const days = (from, to) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;

/**
 * @typedef {{ number: number, state: "open" | "closed", type: string | null }} Issue
 * @typedef {{ rule: keyof typeof RULES, repo: string, ref: string, line?: number }} Finding
 */

/**
 * @param {object} input
 * @param {string} input.repo the repository's name, without the owner
 * @param {string} input.owner the organization
 * @param {string | null} input.roadmap the ROADMAP's text, null when the repository has none
 * @param {Issue[]} input.issues every issue of this repository, open and closed (not pull requests)
 * @param {(repo: string, number: number) => "open" | "closed" | null} input.stateOf the state of an issue of another repository of the organization, null when unknown
 * @param {string} input.today YYYY-MM-DD
 * @param {number} input.staleDays how long a claim may go without a check
 * @returns {Finding[]}
 */
export function parityFindings({ repo, owner, roadmap, issues, stateOf, today, staleDays }) {
  if (roadmap === null) return [{ rule: "missing", repo, ref: "ROADMAP" }];
  const own = new Map(issues.map((issue) => [issue.number, issue]));
  const findings = [];
  const add = (rule, ref, line) => findings.push({ rule, repo, ref, ...(line === undefined ? {} : { line }) });

  // What a link says about its issue, or null when it cannot be known (another
  // owner, a pull request, an issue the listing did not return): never a finding.
  const stateOfRef = (ref) => {
    const target = ref.repo ?? `${owner}/${repo}`;
    if (!target.startsWith(`${owner}/`)) return null;
    const name = target.slice(owner.length + 1);
    return name === repo ? (own.get(ref.number)?.state ?? null) : stateOf(name, ref.number);
  };

  const listed = new Set(); // this repository's issues a Now or Next entry links
  for (const entry of roadmapEntries(roadmap)) {
    for (const ref of entry.issues) {
      if (PLANNED.has(entry.section) && (ref.repo ?? `${owner}/${repo}`) === `${owner}/${repo}`) listed.add(ref.number);
    }

    // A standing duty is never finished, so it is not an issue: `ongoing: true` says so. Work the
    // maintainers track privately has no public issue either: `tracker: KEY-12` says so. Only the key
    // is public, so the check can say that an entry is tracked and never what the tracker holds.
    const tracked = entry.trackers.length > 0;
    if (entry.section === "Now" && entry.issues.length === 0 && !entry.ongoing && !tracked) add("now-unlinked", entry.title, entry.line);

    // A tracker item is as good as an open issue: the work is still being followed, so a closed
    // GitHub issue beside it (the issue the work moved from) is not a stale entry.
    if (LINKING.has(entry.section) && !tracked) {
      const states = entry.issues.map(stateOfRef).filter((state) => state !== null);
      if (states.length > 0 && states.every((state) => state === "closed")) add("link-closed", entry.title, entry.line);
    }

    if (entry.section === "Unverified") {
      const hasOpenIssue = entry.issues.some((ref) => stateOfRef(ref) === "open") || tracked;
      if (entry.checked === null) add("claim-undated", entry.title, entry.line);
      else if (days(entry.checked, today) > staleDays && !hasOpenIssue) add("claim-aged", entry.title, entry.line);
    }

    // A tracked entry keeps its date in the tracker, where an owner can see it and be reminded, so the
    // file's own `revisit:` date is not read for it.
    if (entry.revisit !== null && entry.revisit < today && !tracked) add("revisit-passed", entry.title, entry.line);
  }

  for (const issue of issues) {
    if (issue.state === "open" && issue.type !== null && COMMITTED.has(issue.type) && !listed.has(issue.number)) add("work-unlisted", `#${issue.number}`);
  }
  return findings;
}

/**
 * Counts only: how many findings per rule, and in how many repositories. Safe to
 * publish from the public repository, because nothing in it names a repository,
 * an entry or an issue.
 * @param {Finding[]} findings
 * @param {number} repositories how many were checked
 * @returns {string} empty when there is nothing to report
 */
export function publicSummary(findings, repositories) {
  if (findings.length === 0) return "";
  const affected = new Set(findings.map((finding) => finding.repo)).size;
  const lines = [`${findings.length} findings in ${affected} of ${repositories} repositories`];
  for (const rule of Object.keys(RULES)) {
    const count = findings.filter((finding) => finding.rule === rule).length;
    if (count > 0) lines.push(`${String(count).padStart(4)}  ${rule}: ${RULES[rule]}`);
  }
  return `${lines.join("\n")}\n`;
}

/**
 * Every finding with its repository and entry, for a local run only.
 * @param {Finding[]} findings
 * @returns {string} empty when there is nothing to report
 */
export function detailedSummary(findings) {
  if (findings.length === 0) return "";
  const lines = findings.map((f) => `${f.repo}: ${f.rule}: ${f.ref}${f.line === undefined ? "" : ` (line ${f.line})`}`);
  return `${lines.join("\n")}\n`;
}
