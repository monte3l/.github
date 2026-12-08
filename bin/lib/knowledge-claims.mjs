// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

/**
 * The deterministic half of the claim check on the `knowledge/` wiki. Pure
 * functions, no I/O: `bin/knowledge-claims.mjs` reads the files and passes the
 * text in, and `.claude/workflows/knowledge-claims.js` does the judging.
 *
 * A claim is the sentence of a wiki page that links a source card, or a whole
 * table row that does. The workflow asks one verifier per claim whether the
 * cited cards say it, so what counts as "one claim" is decided here, in code, and
 * not by a model. A sentence that links no card is not a claim: it is often the
 * page describing this repository's own script, which no card can hold. The result is counted, never per page: `knowledge/claims-check.json`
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

// Spans whose full stops are not sentence ends: code (`llms.txt`), a link's path (../raw/a.md), an abbreviation.
const PROTECTED_RES = [/`[^`\n]*`/g, /\]\([^)\n]*\)/g, /\b(?:e\.g|i\.e|vs|etc|approx)\./gi];
const SENTENCE_END_RE = /(?<=[.!?]["'”)\]*_]*)\s+(?=["'“(\[*_`\u0000]*[A-Z0-9])/;
const MARK = "\u0000";

/**
 * @param {string} text one paragraph or list item, on a single line
 * @returns {string[]} its sentences, with code spans and link paths left whole
 */
export function splitSentences(text) {
  const kept = [];
  let masked = text;
  for (const re of PROTECTED_RES) {
    masked = masked.replace(re, (span) => {
      kept.push(span);
      return `${MARK}${kept.length - 1}${MARK}`;
    });
  }
  return masked
    .split(SENTENCE_END_RE)
    .map((part) => part.replace(new RegExp(`${MARK}(\\d+)${MARK}`, "g"), (_, index) => kept[Number(index)]).trim())
    .filter((part) => part !== "");
}

// A claim that leans on the sentence before it: it opens with a pronoun or a connective ("It follows...",
// "Therefore..."), or points back with an ordinal ("joined the first four"). Narrow on purpose: "the first
// push" is not a reference back, and a broad rule would hand most claims a context they do not need.
const OPENING_REF_RE = /^(?:it|its|they|their|them|this|that|these|those|such|both|each|therefore|thus|so|then|also|however|but|and)\b/i;
const ORDINAL_REF_RE = /\bthe (?:first|second|third|fourth|fifth|last|other|remaining) (?:one|ones|two|three|four|five|six|seven)\b|\bthe (?:above|former|latter)\b/i;

/** @param {string} sentence @returns {boolean} whether the sentence needs the one before it to be understood */
function leansOnPrevious(sentence) {
  const opening = sentence
    .replace(LIST_ITEM_RE, "")
    .replace(/^\*\*[^*]+\*\*\s*/, "")
    .replace(/^[("'“[]+/, "")
    .trim();
  return OPENING_REF_RE.test(opening) || ORDINAL_REF_RE.test(sentence);
}

// A sentence about this organization's own work that cites a card only for provenance: "X was not tried",
// "Y was not evaluated", or the count of our own first clean run. No card can hold it, and a run showed a
// verifier reading the card's account of something else as a contradiction. Narrow on purpose: a
// dated observation ("On 2026-11-19, the API answered 403") is a fact a card records, so it stays a claim.
const OWN_STATEMENT_RES = [
  /\b(?:was|were|is|are|has been|have been) not (?:tried|evaluated|adopted)\b/i,
  /\b(?:first|last|latest) clean run\b/i,
];

/** @param {string} sentence @returns {boolean} whether the sentence is the organization speaking about what it did or measured itself */
export const isOwnStatement = (sentence) => OWN_STATEMENT_RES.some((re) => re.test(sentence.replace(/\[[^\]]*\]\([^)]*\)/g, "")));

/** @param {string} sentence @returns {boolean} a sentence that is only a bold label, such as `**Why a report.**` */
const isBoldLead = (sentence) => /^\*\*[^*]+\*\*$/.test(sentence.replace(LIST_ITEM_RE, "").trim());

/**
 * Every claim on one wiki page, and how many sentences were left out.
 *
 * A claim is the sentence that links a source card, because that sentence is
 * what the card is cited for. A sentence beside it that links no card is not
 * checked: it is often the page describing this repository's own script, which no
 * card can hold, and a verifier judges it against a card that cannot. Two
 * exceptions keep the headline of a paragraph: a bold label sentence directly
 * before the first linked sentence goes with it, and a table row is one claim,
 * because its cells are not sentences.
 *
 * @param {string} rel the page's path, such as `knowledge/wiki/a.md`
 * @param {string} text the page
 * @returns {{ claims: Array<{ id: string, page: string, line: number, text: string, context: string, cards: string[] }>, uncited: number, own: number }}
 *   `context` is the sentence before the claim when the claim leans on it, else an empty string; `own` counts
 *   the cited sentences left out because they are the organization's own statement, see {@link isOwnStatement}
 */
export function extractClaimsWithStats(rel, text) {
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
  const claims = [];
  let uncited = 0;
  let own = 0;
  for (const block of blocks) {
    const joined = block.parts.join(" ");
    if (citedCards(joined).length === 0) continue;
    const make = (index, claimText, context = "") => ({ id: `${slug}#${block.line}.${index}`, page: rel, line: block.line, text: claimText, context, cards: citedCards(claimText) });
    if (block.row) {
      claims.push(make(1, joined));
      continue;
    }
    const sentences = splitSentences(joined);
    let lead = null;
    sentences.forEach((sentence, position) => {
      if (citedCards(sentence).length > 0 && isOwnStatement(sentence)) {
        // counted apart from the uncited ones: it does cite a card, but only for provenance
        lead = null;
        own += 1;
      } else if (citedCards(sentence).length > 0) {
        // The sentence before it, for a verifier to read and not to judge, when this one cannot be understood without it.
        const previous = position > 0 ? sentences[position - 1] : "";
        const context = previous !== "" && previous !== lead && leansOnPrevious(sentence) ? previous : "";
        claims.push(make(position + 1, lead === null ? sentence : `${lead} ${sentence}`, context));
        lead = null;
      } else if (isBoldLead(sentence) && lead === null && !claims.some((claim) => claim.line === block.line)) {
        lead = sentence;
      } else {
        // an unlinked sentence between a label and the linked one means the label is not its headline
        lead = null;
        uncited += 1;
      }
    });
  }
  return { claims, uncited, own };
}

/**
 * @param {string} rel the page's path
 * @param {string} text the page
 * @returns {Array<{ id: string, page: string, line: number, text: string, cards: string[] }>} the claims, see {@link extractClaimsWithStats}
 */
export function extractClaims(rel, text) {
  return extractClaimsWithStats(rel, text).claims;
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

// not_checked_*: the sentences the check leaves out (see extractClaimsWithStats), recorded beside the verdicts
// so that a count of zero unsupported cannot be read as "the whole wiki was checked".
const COUNT_KEYS = ["checked_on", "checked", "partial", "unsupported", "not_checked_uncited", "not_checked_own"];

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
  for (const key of ["checked", "partial", "unsupported", "not_checked_uncited", "not_checked_own"]) {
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
 * file and gets no line for it, so adopting the check is a choice. A line names
 * only the date the check ran, never today or an age in days, so the same counts
 * give the same text on any day.
 *
 * @param {{ counts: { checked_on: string, checked: number, partial: number, unsupported: number, not_checked_uncited: number, not_checked_own: number } | null, staleClaims: number, today: string, maxAgeDays: number }} input
 * @returns {string[]} lines starting `CLAIMS`
 */
export function claimFindings({ counts, staleClaims, today, maxAgeDays }) {
  const findings = [];
  if (counts !== null) {
    if (counts.unsupported > 0) findings.push(`CLAIMS  ${counts.unsupported} of ${counts.checked} claims were not supported by the card they cite (checked ${counts.checked_on})`);
    if (counts.partial > 0) findings.push(`CLAIMS  ${counts.partial} of ${counts.checked} claims say more than the card they cite (checked ${counts.checked_on})`);
    const age = daysBetween(counts.checked_on, today);
    if (age > maxAgeDays) findings.push(`CLAIMS  the claim check last ran on ${counts.checked_on} (limit ${maxAgeDays} days)`);
    else if (age < 0) findings.push(`CLAIMS  the claim check is dated ${counts.checked_on}, which is in the future`);
  }
  if (staleClaims > 0) findings.push(`CLAIMS  ${staleClaims} claims cite a card that a later card replaces`);
  return findings;
}

/**
 * What the claim check left out, said beside its counts so a clean count is never
 * shown without what it does not cover. A note is not a finding: sentences about
 * this repository's own scripts cite no card and never will, so counting them as
 * something to review would keep the issue open for good.
 *
 * @param {{ not_checked_uncited: number, not_checked_own: number } | null} counts
 * @returns {string[]} lines starting `NOTE`
 */
export function claimNotes(counts) {
  if (counts === null) return [];
  const left = counts.not_checked_uncited + counts.not_checked_own;
  if (left === 0) return [];
  return [`NOTE    ${left} sentences were not checked: ${counts.not_checked_uncited} cite no card, ${counts.not_checked_own} are our own statements`];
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
    // The hash covers the context too: a verdict given with one antecedent does not stand for another.
    claims: claims.map((claim) => ({ ...claim, hash: claimHash(`${claim.text}\n${claim.context ?? ""}`), stale: claim.cards.filter((card) => superseded.has(card)) })),
  };
}

/**
 * Turn the opening angle bracket of the tags that frame a claim, its context and a
 * card into an entity, so a card or claim that contains `</card>` cannot close its
 * own block early and put what follows outside the data.
 *
 * @param {unknown} text
 * @returns {string}
 */
export function defang(text) {
  return String(text).replace(/<(?=\/?(?:card|claim|context)\b)/gi, "&lt;");
}

/**
 * What a verifier reads for one claim: its context, the claim and the cards it cites, each in its
 * own tag and defanged. The workflow is handed only the path of this text, never the text itself,
 * so a model never copies a claim or a card on the way to the verifier.
 *
 * @param {{ text: string, context?: string, cards: string[] }} claim
 * @param {Map<string, string>} cardTexts
 * @returns {string}
 */
export function claimFrame(claim, cardTexts) {
  const parts = [];
  if (claim.context) parts.push(`<context>\n${defang(claim.context)}\n</context>`);
  parts.push(`<claim>\n${defang(claim.text)}\n</claim>`);
  for (const card of claim.cards) {
    if (!cardTexts.has(card)) throw new Error(`${card} does not exist`);
    parts.push(`<card path="${defang(card)}">\n${defang(cardTexts.get(card))}\n</card>`);
  }
  return `${parts.join("\n\n")}\n`;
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
