// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

/**
 * Reads a repository's ROADMAP.md against the tracking policy
 * (blueprint/tracking.md): five headings in a fixed order and a valid
 * `reviewed:` date in the frontmatter. It is the one parser behind the
 * `roadmap: sections` baseline item, so the script and the tests cannot
 * disagree about what a ROADMAP is.
 *
 * It does not judge how old the date is. The docs kit owns page age (a page is
 * stale after 180 days), and a second age rule here would be a second
 * convention for the same date.
 *
 * As a command it reads the file on stdin and exits 0 when it is as the policy
 * says, 1 when it is not (each problem on stdout), 2 on a usage error. Run by
 * hand with `node bin/lib/roadmap.mjs --today 2027-01-01 < ROADMAP.md`.
 */
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseFrontmatter, isDate } from "./knowledge.mjs";

// `import.meta.url` is symlink-resolved and percent-encoded, `process.argv[1]`
// is neither, so comparing them as strings is false under a symlinked or spaced
// path: the command would then print nothing and read as a clean ROADMAP.
function isEntryPoint() {
  try {
    return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

/**
 * The sections in the order the policy requires. A heading matches by prefix,
 * so `## Now: the 1.x series` is the `Now` section: the repositories already
 * qualify that heading with their release line.
 */
export const SECTIONS = ["Now", "Next 12 months", "Known limits", "Unverified", "What this project will not do"];

/**
 * Where a repository may keep its ROADMAP, in the order to try: the path it is
 * registered with in `blueprint/projects.json` (`roadmap`), then the two places
 * the baseline looks. The parity check and the Project sync read through this, so
 * they cannot disagree about which file is the roadmap.
 * @param {{ roadmap?: string }} project an entry of blueprint/projects.json
 * @returns {string[]}
 */
export const roadmapPaths = (project) => [...new Set([project.roadmap ?? "ROADMAP.md", "ROADMAP.md", "docs/ROADMAP.md"])];

/** @param {string} heading the text after `## ` @param {string} section @returns {boolean} */
const matches = (heading, section) => heading === section || heading.startsWith(`${section}:`) || heading.startsWith(`${section} `);

/**
 * @param {string} text a whole ROADMAP.md
 * @param {{ today?: string }} [options] today as YYYY-MM-DD, to reject a date that has not happened
 * @returns {string[]} what the policy says is wrong, empty when nothing is
 */
export function roadmapProblems(text, { today } = {}) {
  const problems = [];
  const source = text.replace(/\r\n/g, "\n");

  const front = parseFrontmatter(source);
  if (front === null) problems.push("no frontmatter: add a `reviewed: YYYY-MM-DD` line between two `---` lines");
  else if ("error" in front) problems.push(`frontmatter: ${front.error}`);
  else {
    const reviewed = front.data.reviewed;
    if (typeof reviewed !== "string" || reviewed === "") problems.push("frontmatter has no `reviewed:` date");
    else if (!isDate(reviewed)) problems.push(`\`reviewed: ${reviewed}\` is not a real YYYY-MM-DD date`);
    else if (today !== undefined && reviewed > today) problems.push(`\`reviewed: ${reviewed}\` has not happened yet`);
  }

  // Headings inside a fenced code block are examples, not sections.
  let fenced = false;
  const headings = [];
  for (const line of source.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    else if (!fenced) {
      const found = /^## (\S.*?)\s*$/.exec(line);
      if (found) headings.push(found[1]);
    }
  }

  let from = 0;
  for (const section of SECTIONS) {
    const index = headings.findIndex((heading, at) => at >= from && matches(heading, section));
    if (index !== -1) {
      from = index + 1;
    } else if (headings.some((heading) => matches(heading, section))) {
      problems.push(`\`## ${section}\` is out of order: the sections go ${SECTIONS.join(", ")}`);
    } else {
      problems.push(`no \`## ${section}\` section`);
    }
  }

  // An entry's identity is its section and title, so two with the same one cannot
  // be told apart by anything that follows an entry from one run to the next.
  const seen = new Set();
  for (const entry of parseEntries(source)) {
    if (seen.has(entry.id)) problems.push(`two entries in \`## ${entry.section}\` share the title "${entry.title}" (line ${entry.line}): give each its own`);
    seen.add(entry.id);
    for (const bad of entry.badDates) problems.push(`line ${entry.line}: \`${bad}\` is not a real YYYY-MM-DD date`);
  }
  return problems;
}

/**
 * A reference to an issue or pull request, as written in an entry. `repo` is
 * null for a bare `#12`, which means the repository the ROADMAP belongs to.
 * @typedef {{ repo: string | null, number: number }} IssueRef
 */

/**
 * One entry of a ROADMAP section: a top-level bullet or numbered item, or a table
 * row (the Unverified table). This is what the parity check and the Project sync follow.
 * @typedef {object} RoadmapEntry
 * @property {string} section one of SECTIONS
 * @property {string} title the bold lead of a bullet, else its first sentence; the first cell of a row
 * @property {string} id `<section>/<title>` as slugs: stable while the title is
 * @property {IssueRef[]} issues every issue or pull request the entry links, once each
 * @property {string | null} checked `checked: YYYY-MM-DD` (or a table cell that is only a date): when it was last looked at
 * @property {string | null} revisit `revisit: YYYY-MM-DD`: when to look again
 * @property {boolean} ongoing `ongoing: true`: a standing duty that is never finished, so it links no issue
 * @property {string[]} trackers the keys after `tracker:` (`tracker: M3L-12`, or several separated by commas): items of the private tracker that track this entry, so it needs no public issue
 * @property {number} line 1-based line of the entry in the file
 */

const slug = (text) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) // as long as a title, so two titles that differ late do not share an id
    .replace(/-+$/g, "");

/** Markdown that carries no words: emphasis marks, code ticks, and the target of a link. */
const plain = (text) =>
  text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*`]/g, "")
    .replace(/(^|\s)_+(?=\S)|(?<=\S)_+(?=\s|$)/g, "$1") // emphasis underscores, never the ones inside CLAUDE_PLUGIN_DATA
    .replace(/\s+/g, " ")
    .trim();

// A full URL, `owner/name#12`, or a bare `#12`. The digits must end the token, so
// a link anchor such as `#1-intro` is not read as issue 1, and a bare `#12` must
// not follow a word, a slash, `&` (`&#39;`) or another `#`.
const ISSUE_REF = /https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(?:issues|pull)\/(\d+)(?![\w-])|(?<![\w/.&#-])([\w.-]+\/[\w.-]+)#(\d+)(?![\w-])|(?<![\w/&#.-])#(\d+)(?![\w-])/g;

/** @param {string} text @returns {IssueRef[]} */
function issueRefs(text) {
  const seen = new Set();
  const refs = [];
  for (const found of text.matchAll(ISSUE_REF)) {
    const repo = found[1] ?? found[3] ?? null;
    const number = Number(found[2] ?? found[4] ?? found[5]);
    const key = `${repo ?? ""}#${number}`;
    if (!seen.has(key)) {
      seen.add(key);
      refs.push({ repo, number });
    }
  }
  return refs;
}

// A key followed by something that starts like a date. Prose such as "it was
// checked: the guide says" is not a date, so a value that does not start with a
// digit is not read. Code spans are cut first, so the syntax can be quoted.
const DATE_KEY = /\b(checked|revisit):\s*(\d[^\s,;)]*)/g;

// A standing duty, which is never finished and so has no issue: `ongoing: true`.
// The word alone is ordinary prose ("ongoing maintenance"), so only the key counts.
const ONGOING = /\bongoing:\s*true\b/;

// Work the maintainers track in the private tracker has no public issue: `tracker: M3L-12`, or a list
// (`tracker: M3L-12, M3L-13`). Only the key is written here, never the item's title, because this file
// is public. Like `ongoing`, the word alone is prose ("the tracker: what it holds"), so only a Jira-style
// key right after the colon counts, and a code span is cut first so the syntax can be quoted.
// The key must end the token: `M3L-12abc` and the longer `CVE-2026-1234` are not tracker keys.
const TRACKER = /\btracker:\s*([A-Z][A-Z0-9]*-\d+(?:\s*,\s*[A-Z][A-Z0-9]*-\d+)*)(?![\w-])/g;

/** @param {string} title @param {string} text @param {number} line @param {string} section @returns {RoadmapEntry & { badDates: string[] }} */
function makeEntry(section, title, text, line) {
  const dates = { checked: null, revisit: null };
  const badDates = [];
  const bare = text.replace(/`[^`]*`/g, " ");
  for (const found of bare.matchAll(DATE_KEY)) {
    const value = found[2].replace(/[.:!?]+$/, ""); // a sentence may end on the date
    if (isDate(value)) dates[found[1]] ??= value;
    else badDates.push(`${found[1]}: ${value}`);
  }
  const ongoing = ONGOING.test(bare);
  const trackers = [...new Set([...bare.matchAll(TRACKER)].flatMap((found) => found[1].split(/\s*,\s*/)))];
  return { section, title, id: `${slug(section)}/${slug(title)}`, issues: issueRefs(text), checked: dates.checked, revisit: dates.revisit, ongoing, trackers, line, badDates };
}

/** The title of a bullet: its bold lead, else the first sentence, cut at 80 characters. */
function bulletTitle(text) {
  const bold = /^\*\*(.+?)\*\*/.exec(text);
  const lead = bold ? bold[1] : plain(text).split(/(?<=[.!?])\s/)[0];
  return plain(lead).replace(/[.:]$/, "").slice(0, 80);
}

/**
 * Splits a ROADMAP into its entries. A top-level `-` or `*` bullet, or a numbered
 * item (`1.` or `1)`, for a plan written in the order it will be done), is one
 * entry, with its indented and lazy continuation lines. A table row is one entry, and a
 * table's header row is not. Code fences are skipped, and so is anything before
 * the first policy section or under a heading the policy does not name.
 *
 * @param {string} text a whole ROADMAP.md
 * @returns {Array<RoadmapEntry & { badDates: string[] }>}
 */
function parseEntries(text) {
  const entries = [];
  let section = null;
  let fenced = false;
  let open = null; // the bullet still collecting continuation lines: { section, title, text, line }
  let lastRow = null; // the previous table row, which is a header if a separator follows

  const flush = () => {
    if (open) entries.push(makeEntry(open.section, open.title, open.text, open.line));
    open = null;
  };

  for (const [index, line] of text.replace(/\r\n/g, "\n").split("\n").entries()) {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;

    if (/^#{1,6} /.test(line)) {
      flush();
      lastRow = null;
      const heading = /^## (\S.*?)\s*$/.exec(line);
      // Only a `##` heading changes the section: a deeper one stays inside it.
      if (heading) section = SECTIONS.find((name) => matches(heading[1], name)) ?? null;
      continue;
    }
    if (section === null) continue;

    const row = /^\|(.*)\|\s*$/.exec(line);
    if (row) {
      flush();
      if (/^[\s:|-]+$/.test(row[1]) && row[1].includes("-")) {
        if (lastRow) entries.splice(entries.indexOf(lastRow), 1); // the row above was the header
        lastRow = null;
        continue;
      }
      const cells = row[1].split("|").map((cell) => cell.trim());
      const entry = makeEntry(section, plain(cells[0] ?? ""), row[1], index + 1);
      const dated = cells.slice(1).find((cell) => isDate(cell));
      if (dated && entry.checked === null) entry.checked = dated;
      entries.push(entry);
      lastRow = entry;
      continue;
    }
    lastRow = null;

    const bullet = /^(?:[-*]|\d+[.)]) +(.*)$/.exec(line);
    if (bullet) {
      flush();
      open = { section, title: bulletTitle(bullet[1]), text: bullet[1], line: index + 1 };
    } else if (open && line.trim() !== "") {
      open.text += ` ${line.trim()}`;
    } else {
      flush();
    }
  }
  flush();
  return entries;
}

/**
 * The entries of a ROADMAP, without the bookkeeping the policy check uses.
 * @param {string} text a whole ROADMAP.md
 * @returns {RoadmapEntry[]}
 */
export function roadmapEntries(text) {
  return parseEntries(text).map(({ badDates, ...entry }) => entry);
}

/** The command line. Kept apart from the parser so a test can call it without a process. */
async function main(argv) {
  let today;
  let asEntries = false;
  for (let at = 0; at < argv.length; at += 1) {
    if (argv[at] === "--today" && isDate(argv[at + 1] ?? "")) {
      today = argv[at + 1];
      at += 1;
    } else if (argv[at] === "--entries") {
      asEntries = true;
    } else {
      process.stderr.write("usage: node bin/lib/roadmap.mjs [--today YYYY-MM-DD] [--entries] < ROADMAP.md\n");
      return 2;
    }
  }
  let text = "";
  for await (const chunk of process.stdin) text += chunk;
  if (asEntries) {
    process.stdout.write(`${JSON.stringify(roadmapEntries(text), null, 2)}\n`);
    return 0;
  }
  const problems = roadmapProblems(text, { today });
  for (const problem of problems) process.stdout.write(`${problem}\n`);
  return problems.length === 0 ? 0 : 1;
}

if (isEntryPoint()) process.exitCode = await main(process.argv.slice(2));
