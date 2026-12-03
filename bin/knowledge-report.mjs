#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

/**
 * What in the `knowledge/` wiki needs a person to look at.
 *
 *   node bin/knowledge-report.mjs [--max-age-days N] [--today YYYY-MM-DD]
 *
 * Prints one line per finding, then a summary:
 *
 *   STALE    a wiki page whose `reviewed` date is more than N days ago (default 180)
 *   FUTURE   a `reviewed` date after today, which would hide the page from this report
 *   INVALID  a wiki page whose frontmatter cannot be read (`--check` says why)
 *   ORPHAN   a source card that no wiki page cites
 *   DEAD     a wiki page that cites a card that does not exist
 *   CLAIMS   the claim check (`/knowledge claims`): claims a card does not support,
 *            claims that say more than their card, a check that has not run for
 *            the age limit, and claims that cite a card a later card replaces.
 *            Counts only, read from `knowledge/claims-check.json`; without that
 *            file the check was never run and only the last one can appear
 *   NOTE     how many sentences the claim check left out (those that cite no card
 *            and our own statements). Printed after the findings, never counted,
 *            never sets exit 1
 *
 * It reads only the repository and never changes anything. A finding is not a
 * build failure, so a stale page cannot block a merge: `freshness.yml` turns the
 * report into one issue. The structure of the wiki is `bin/knowledge-parity.mjs`.
 *
 * Exit codes: 0 nothing to review, 1 something to review, 2 usage, 3 a file
 * could not be read.
 */
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const usage = (message) => {
  console.error(`knowledge-report: ${message}`);
  console.error("usage: node bin/knowledge-report.mjs [--max-age-days N] [--today YYYY-MM-DD]");
  process.exit(2);
};

const args = process.argv.slice(2);
const root = path.resolve(import.meta.dirname, "..");
const markdownIn = async (dir) => (existsSync(dir) ? (await readdir(dir)).filter((name) => name.endsWith(".md")).sort() : []);

try {
  // Loaded here, not at the top: a module that fails to load must exit 3 (it could not
  // check), never 1, which the workflow reads as "findings".
  const { isDate, parseFrontmatter, reviewFindings } = await import("./lib/knowledge.mjs");
  const { cardIdentity, claimFindings, claimNotes, countStaleClaims, countsProblems, extractClaims, supersededCards } = await import("./lib/knowledge-claims.mjs");
  let maxAgeDays = 180;
  let today = new Date().toISOString().slice(0, 10);
  for (let i = 0; i < args.length; i += 2) {
    const value = args[i + 1];
    if (args[i] === "--max-age-days" && /^\d+$/.test(value ?? "")) maxAgeDays = Number(value);
    else if (args[i] === "--today" && isDate(value)) today = value;
    else usage(`cannot use "${args.slice(i, i + 2).join(" ")}"`);
  }
  const cards = (await markdownIn(path.join(root, "knowledge/raw"))).map((name) => `raw/${name}`);
  const pages = [];
  const claims = [];
  for (const name of await markdownIn(path.join(root, "knowledge/wiki"))) {
    const rel = `knowledge/wiki/${name}`;
    const text = await readFile(path.join(root, rel), "utf8");
    claims.push(...extractClaims(rel, text));
    const parsed = parseFrontmatter(text);
    // A page whose date cannot be read is INVALID, not stale on an invented date. Its sources are
    // still collected when they parse, so the cards it cites are not reported as orphans.
    const data = parsed !== null && !("error" in parsed) ? parsed.data : {};
    pages.push({
      rel,
      reviewed: isDate(data.reviewed) ? data.reviewed : null,
      sources: Array.isArray(data.sources) ? data.sources : [],
    });
  }
  const findings = reviewFindings({ pages, cards, today, maxAgeDays });

  // The claim check. The counts file is opt-in, so a missing one is not a finding; a
  // file that is not counts only is, and nothing is read from it then.
  const identities = [];
  for (const card of cards) {
    const identity = cardIdentity(await readFile(path.join(root, "knowledge", card), "utf8"));
    if (identity !== null) identities.push({ rel: card, ...identity });
  }
  const countsFile = path.join(root, "knowledge/claims-check.json");
  let counts = null;
  if (existsSync(countsFile)) {
    let value = null;
    try {
      value = JSON.parse(await readFile(countsFile, "utf8"));
    } catch {
      findings.push("INVALID knowledge/claims-check.json: it is not valid JSON");
    }
    const problems = value === null ? [] : countsProblems(value);
    if (value !== null && problems.length === 0) counts = value;
    for (const problem of problems) findings.push(`INVALID ${problem}`);
  }
  const staleClaims = countStaleClaims(claims, supersededCards(identities));
  findings.push(...claimFindings({ counts, staleClaims, today, maxAgeDays }));

  for (const line of findings) console.log(line);
  for (const line of claimNotes(counts)) console.log(line);
  console.log(`\n${findings.length} to review (${pages.length} pages, ${cards.length} cards, limit ${maxAgeDays} days)`);
  process.exitCode = findings.length === 0 ? 0 : 1;
} catch (error) {
  console.error(`knowledge-report: ${error.message}`);
  process.exitCode = 3;
}
