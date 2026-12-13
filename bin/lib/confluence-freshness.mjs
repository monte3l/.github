// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

/**
 * The rules of the Confluence freshness check (tracker: M3L-292), apart from the calls that read Confluence
 * (`bin/confluence-freshness.mjs`), so they can be tested without a site.
 *
 * A page's age is the newer of its last edit (the time of its latest version) and its `reviewed` date. The
 * limit is 180 days, the same as the docs kit's freshness check. The `reviewed` date comes from a content
 * property with the key `reviewed` whose value is a `YYYY-MM-DD` string, or else from a "Reviewed" row of a
 * Page Properties macro in the page, which is how a person sets one in the editor.
 *
 * The report goes into an issue of a public repository, and the pages are private, so it never names a page:
 * each page is a link by its ID, which opens only for someone signed in to the site. It also names no date
 * that moves on its own (not today, not an age in days), so the same findings print the same text every week.
 */

export const DEFAULT_MAX_AGE_DAYS = 180;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** @param {unknown} value */
export function isDate(value) {
  if (typeof value !== "string" || !DATE_RE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Whole days from date A to date B, both `YYYY-MM-DD`. */
export function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/**
 * A table cell as plain text. The result is only ever compared with "Reviewed" or tested as a date, never
 * written out, but it still holds no `<` or `>`. Tags are dropped in one pass over the characters, not with a
 * regex replace: removing tags once can leave a new one behind (`<<b>x>`).
 */
function decode(text) {
  let plain = "";
  let depth = 0;
  for (const char of text) {
    if (char === "<") depth += 1;
    else if (char === ">") depth = Math.max(0, depth - 1);
    else if (depth === 0) plain += char;
  }
  return plain
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .trim();
}

/**
 * The "Reviewed" value of a Page Properties macro (`details`) in a page's storage body, or null when there is
 * none. Only the first such macro counts, and only a row whose header cell says "Reviewed".
 *
 * @param {string} storage the page body in storage format
 * @returns {string | null} the cell text as written, which may not be a date
 */
export function reviewedFromStorage(storage) {
  if (typeof storage !== "string") return null;
  const macro = storage.match(/<ac:structured-macro\b[^>]*ac:name="details"[^>]*>([\s\S]*?)<\/ac:structured-macro>/);
  if (!macro) return null;
  for (const row of macro[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)) {
    const cells = [...row[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((cell) => decode(cell[1]));
    if (cells.length >= 2 && /^reviewed$/i.test(cells[0])) {
      // A date picked in the editor is a <time datetime="YYYY-MM-DD"/> element with no text.
      const time = row[1].match(/<time\b[^>]*datetime="([^"]+)"/);
      return time ? time[1] : cells[1];
    }
  }
  return null;
}

/**
 * The `reviewed` state of a page: from the content property if it has one, else from its Page Properties macro.
 *
 * @param {{ property?: unknown, storage?: string }} page
 * @returns {{ state: "none" } | { state: "valid", date: string } | { state: "invalid" }}
 */
export function reviewedOf({ property, storage }) {
  const raw = property !== undefined ? property : reviewedFromStorage(storage ?? "");
  if (raw === null || raw === undefined) return { state: "none" };
  return isDate(raw) ? { state: "valid", date: raw } : { state: "invalid" };
}

/**
 * @typedef {{ id: string, edited: string, reviewed: ReturnType<typeof reviewedOf> }} Page
 *   `edited` is the `YYYY-MM-DD` of the page's latest version
 * @typedef {{ id: string, kind: "STALE" | "FUTURE" | "INVALID", detail: string }} Finding
 */

/**
 * @param {{ pages: Page[], today: string, maxAgeDays?: number }} input
 * @returns {Finding[]} sorted by page ID, then kind
 */
export function freshnessFindings({ pages, today, maxAgeDays = DEFAULT_MAX_AGE_DAYS }) {
  /** @type {Finding[]} */
  const findings = [];
  for (const page of pages) {
    let reviewed = null;
    if (page.reviewed.state === "invalid") {
      findings.push({ id: page.id, kind: "INVALID", detail: "reviewed is not a date written YYYY-MM-DD" });
    } else if (page.reviewed.state === "valid") {
      if (page.reviewed.date > today) findings.push({ id: page.id, kind: "FUTURE", detail: `reviewed ${page.reviewed.date} is in the future` });
      else reviewed = page.reviewed.date;
    }
    // YYYY-MM-DD sorts as text in date order, so the last one is the newest.
    const touched = [page.edited, reviewed].filter((date) => date !== null).sort().at(-1);
    if (daysBetween(touched, today) > maxAgeDays) {
      findings.push({ id: page.id, kind: "STALE", detail: `last touched ${touched} (${touched === reviewed ? "reviewed" : "last edit"})` });
    }
  }
  const numeric = (a, b) => (BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0);
  return findings.sort((a, b) => numeric(a.id, b.id) || a.kind.localeCompare(b.kind));
}

/**
 * The issue body: counts, then one line per finding with a link to the page by its ID and no title.
 *
 * @param {{ findings: Finding[], checked: number, maxAgeDays: number, base: string }} input
 *   `base` is the site's wiki URL, `https://SITE.atlassian.net/wiki`
 * @returns {string}
 */
export function renderReport({ findings, checked, maxAgeDays, base }) {
  const pages = new Set(findings.map((f) => f.id)).size;
  const lines = [
    `${pages} of ${checked} Confluence pages under the watched page need review: neither edited nor reviewed within ${maxAgeDays} days, or with a review date that cannot be read.`,
    "",
  ];
  if (findings.length > 0) {
    lines.push("| Page | Finding | Detail |", "| --- | --- | --- |");
    for (const f of findings) lines.push(`| [${f.id}](${base.replace(/\/$/, "")}/pages/viewpage.action?pageId=${f.id}) | ${f.kind} | ${f.detail} |`);
    lines.push(
      "",
      "Open each page, then edit it or set its review date: a Page Properties row **Reviewed** with the date, or a content property `reviewed` with a `YYYY-MM-DD` string. Never set a review date only to clear this issue.",
    );
  }
  return `${lines.join("\n")}\n`;
}
