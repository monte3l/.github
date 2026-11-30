// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

/**
 * The deterministic half of the claim check on the `knowledge/` wiki. Pure
 * functions, no I/O: `bin/knowledge-claims.mjs` reads the files and passes the
 * text in, and `.claude/workflows/knowledge-claims.js` does the judging.
 *
 * A claim is one paragraph, list item or table row of a wiki page that links a
 * source card. The workflow asks one verifier per claim whether the cited cards
 * say it, so what counts as "one claim" is decided here, in code, and not by a
 * model. The result is counted, never per page: `knowledge/claims-check.json`
 * holds numbers only, because this repository is public and the weekly report
 * goes into a public issue.
 */
import { createHash } from "node:crypto";
import { daysBetween, isDate, parseFrontmatter, withoutFences } from "./knowledge.mjs";

const CARD_LINK_RE = /\]\((?:\.\.\/)?(raw\/[a-z0-9][a-z0-9-]*\.md)(?:#[^)\s]*)?\)/g;
const LIST_ITEM_RE = /^\s*(?:[-*+]|\d+[.)])\s+/;
const TABLE_ROW_RE = /^\s*\|/;

/** The verdicts a verifier may give, and the ones a claim ends with. */
export const VERDICTS = ["supported", "partial", "unsupported"];

/** @param {string} text @returns {string[]} the distinct cards a text links, in order, as `raw/<slug>.md` */
function citedCards(text) {
  return [...new Set([...text.matchAll(CARD_LINK_RE)].map((match) => match[1]))];
}

/** @param {string} text a whole wiki page @returns {string} the text with its frontmatter and fenced code blanked, line for line */
function proseOnly(text) {
  const source = text.replace(/\r\n/g, "\n");
  const frontmatter = /^---\n[\s\S]*?\n---[ \t]*(?:\n|$)/.exec(source);
  const blanked = frontmatter ? source.replace(frontmatter[0], frontmatter[0].replace(/[^\n]/g, "")) : source;
  return withoutFences(blanked);
}

/**
 * Every claim on one wiki page: a block of text (a paragraph, a list item or a
 * table row) that links at least one source card. A block that links none is not
 * a claim here, since there is nothing for a verifier to read.
 *
 * @param {string} rel the page's path, such as `knowledge/wiki/a.md`
 * @param {string} text the page
 * @returns {Array<{ id: string, page: string, line: number, text: string, cards: string[] }>}
 */
export function extractClaims(rel, text) {
  const slug = rel.replace(/^.*\//, "").replace(/\.md$/, "");
  const blocks = [];
  let current = null;
  const flush = () => {
    if (current !== null) blocks.push(current);
    current = null;
  };
  proseOnly(text).split("\n").forEach((line, index) => {
    if (line.trim() === "" || /^#{1,6}\s/.test(line)) return flush();
    const startsRow = TABLE_ROW_RE.test(line);
    if (startsRow || LIST_ITEM_RE.test(line) || (current?.row && !startsRow)) flush();
    current ??= { line: index + 1, parts: [], row: startsRow };
    current.parts.push(line.trim());
  });
  flush();
  return blocks
    .map((block) => ({ block, joined: block.parts.join(" ") }))
    .filter(({ joined }) => citedCards(joined).length > 0)
    .map(({ block, joined }) => ({ id: `${slug}#${block.line}`, page: rel, line: block.line, text: joined, cards: citedCards(joined) }));
}

/**
 * Which cards a later card replaces. A card is superseded when another card has
 * the same `url` and a strictly later `accessed` date: `knowledge/CLAUDE.md`
 * says a reading that changes the facts is a new card, never a rewrite. Equal
 * dates are two views of one page, not a replacement.
 *
 * @param {Array<{ rel: string, url: string, accessed: string }>} cards
 * @returns {Map<string, string>} superseded card to the newest card that replaces it
 */
export function supersededCards(cards) {
  const result = new Map();
  for (const card of cards) {
    let newest = null;
    for (const other of cards) {
      if (other.url === card.url && other.accessed > card.accessed && (newest === null || other.accessed > newest.accessed)) newest = other;
    }
    if (newest !== null) result.set(card.rel, newest.rel);
  }
  return result;
}

/**
 * @param {Array<{ cards: string[] }>} claims
 * @param {Map<string, string>} superseded from {@link supersededCards}
 * @returns {number} how many claims cite at least one superseded card
 */
export function countStaleClaims(claims, superseded) {
  return claims.filter((claim) => claim.cards.some((card) => superseded.has(card))).length;
}

/**
 * Counts what the workflow decided. A claim the verifier judged unsupported, or
 * that the skeptic refuted, is `unsupported`; `partial` is a card that says less
 * than the page claims.
 *
 * @param {Array<{ id: string, final: string }>} results
 * @returns {{ checked: number, supported: number, partial: number, unsupported: number }}
 */
export function tally(results) {
  const counts = { checked: 0, supported: 0, partial: 0, unsupported: 0 };
  for (const result of results) {
    if (!VERDICTS.includes(result?.final)) throw new Error(`claim ${String(result?.id)} has no usable verdict: ${JSON.stringify(result?.final)}`);
    counts.checked += 1;
    counts[result.final] += 1;
  }
  return counts;
}

const COUNT_KEYS = ["checked_on", "checked", "partial", "unsupported"];

/**
 * The shape of `knowledge/claims-check.json`: exactly these keys, so a page name
 * or a claim can never end up in a file that a public report reads.
 *
 * @param {unknown} value the parsed file
 * @returns {string[]} problems, empty when it is valid
 */
export function countsProblems(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return ["knowledge/claims-check.json: it must be a JSON object"];
  const problems = [];
  const keys = Object.keys(value).sort();
  if (JSON.stringify(keys) !== JSON.stringify([...COUNT_KEYS].sort())) {
    problems.push(`knowledge/claims-check.json: it must hold exactly ${COUNT_KEYS.join(", ")} (counts only), not ${keys.join(", ") || "nothing"}`);
    return problems;
  }
  if (!isDate(value.checked_on)) problems.push('knowledge/claims-check.json: "checked_on" must be a date, YYYY-MM-DD');
  for (const key of ["checked", "partial", "unsupported"]) {
    if (!Number.isInteger(value[key]) || value[key] < 0) problems.push(`knowledge/claims-check.json: "${key}" must be a whole number of 0 or more`);
  }
  if (problems.length === 0 && value.partial + value.unsupported > value.checked) {
    problems.push('knowledge/claims-check.json: "partial" and "unsupported" together exceed "checked"');
  }
  return problems;
}

/**
 * What the weekly report adds for the claim check. Counts only, like everything
 * this repository publishes. A repository that never ran the check has no counts
 * file and gets no line for it, so adopting the check is a choice.
 *
 * @param {{ counts: { checked_on: string, checked: number, partial: number, unsupported: number } | null, staleClaims: number, today: string, maxAgeDays: number }} input
 * @returns {string[]} lines starting `CLAIMS`
 */
export function claimFindings({ counts, staleClaims, today, maxAgeDays }) {
  const findings = [];
  if (counts !== null) {
    if (counts.unsupported > 0) findings.push(`CLAIMS  ${counts.unsupported} of ${counts.checked} claims were not supported by the card they cite (checked ${counts.checked_on})`);
    if (counts.partial > 0) findings.push(`CLAIMS  ${counts.partial} of ${counts.checked} claims say more than the card they cite (checked ${counts.checked_on})`);
    const age = daysBetween(counts.checked_on, today);
    if (age > maxAgeDays) findings.push(`CLAIMS  the claim check last ran on ${counts.checked_on}, ${age} days ago (limit ${maxAgeDays})`);
    else if (age < 0) findings.push(`CLAIMS  the claim check is dated ${counts.checked_on}, which is after today (${today})`);
  }
  if (staleClaims > 0) findings.push(`CLAIMS  ${staleClaims} claims cite a card that a later card replaces`);
  return findings;
}

/**
 * The input of the workflow: the claims, and the text of every card they cite,
 * so a verifier is given its cards and needs no tools to read anything else.
 *
 * @param {{ today: string, claims: ReturnType<typeof extractClaims>, cardTexts: Map<string, string>, superseded: Map<string, string> }} input
 * @returns {{ today: string, cards: Record<string, string>, claims: Array<{ id: string, hash: string, page: string, line: number, text: string, cards: string[], stale: string[] }> }}
 */
export function workflowInput({ today, claims, cardTexts, superseded }) {
  const cards = {};
  for (const claim of claims) {
    for (const card of claim.cards) {
      if (!cardTexts.has(card)) throw new Error(`${claim.page} cites ${card}, which does not exist`);
      cards[card] = cardTexts.get(card);
    }
  }
  return {
    today,
    cards,
    claims: claims.map((claim) => ({ ...claim, hash: claimHash(claim.text), stale: claim.cards.filter((card) => superseded.has(card)) })),
  };
}

/**
 * A short fingerprint of a claim's text. An id is the page and the line, and a line
 * can hold a different claim after an edit, so a verdict is only counted for the
 * claim it was given for when the workflow sends this back unchanged.
 *
 * @param {string} text
 * @returns {string} twelve hex digits
 */
export function claimHash(text) {
  return createHash("sha256").update(text).digest("hex").slice(0, 12);
}

/** @param {string} text a source card @returns {{ url: string, accessed: string } | null} its frontmatter fields, or null when it has none */
export function cardIdentity(text) {
  const parsed = parseFrontmatter(text);
  if (parsed === null || "error" in parsed) return null;
  const { url, accessed } = parsed.data;
  return typeof url === "string" && isDate(accessed) ? { url, accessed } : null;
}
