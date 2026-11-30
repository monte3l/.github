#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

/**
 * The deterministic half of the claim check on the `knowledge/` wiki.
 *
 *   node bin/knowledge-claims.mjs [--today YYYY-MM-DD]
 *   node bin/knowledge-claims.mjs --frames DIR [--today YYYY-MM-DD]
 *   node bin/knowledge-claims.mjs --record RESULTS.json [--today YYYY-MM-DD]
 *
 * `--frames DIR` is what the workflow is run with: it writes one text file per claim
 * (the claim, its context and the cards it cites) into DIR and prints a short JSON
 * list of ids and hashes, so nothing long is copied into the workflow's arguments.
 *
 * With no mode it prints the input of `.claude/workflows/knowledge-claims.js`
 * as JSON: every claim (a sentence, or a table row, of a wiki page that
 * links a source card), the text of the cards they cite, and the claims that cite
 * a card a later card replaces. It reads the repository and changes nothing.
 *
 * `--record` takes what that workflow returned (`{ "today", "results": [...] }`
 * or the array) and writes `knowledge/claims-check.json`: counts only, because
 * this repository is public and the weekly report goes into a public issue. It
 * stops when a claim has no verdict, has two, or has one for a text that has
 * since changed, so a run that did not finish, or a page edited after it, cannot
 * change the count. `checked_on` is the date the run reports, else `--today`.
 *
 * Exit codes: 0 done, 2 usage, 3 a file could not be read or the results do not
 * match the wiki.
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const usage = (message) => {
  console.error(`knowledge-claims: ${message}`);
  console.error("usage: node bin/knowledge-claims.mjs [--frames DIR | --record RESULTS.json] [--today YYYY-MM-DD]");
  process.exit(2);
};

const root = path.resolve(import.meta.dirname, "..");
const markdownIn = async (dir) => (existsSync(dir) ? (await readdir(dir)).filter((name) => name.endsWith(".md")).sort() : []);

try {
  // Loaded here, not at the top: a module that fails to load must exit 3, never 2.
  const { isDate } = await import("./lib/knowledge.mjs");
  const { cardIdentity, claimFrame, extractClaimsWithStats, supersededCards, tally, workflowInput } = await import("./lib/knowledge-claims.mjs");
  const args = process.argv.slice(2);
  let today = new Date().toISOString().slice(0, 10);
  let record = null;
  let frames = null;
  for (let i = 0; i < args.length; i += 2) {
    const value = args[i + 1];
    if (args[i] === "--today" && isDate(value)) today = value;
    else if (args[i] === "--record" && value) record = value;
    else if (args[i] === "--frames" && value) frames = value;
    else usage(`cannot use "${args.slice(i, i + 2).join(" ")}"`);
  }

  const cardTexts = new Map();
  for (const name of await markdownIn(path.join(root, "knowledge/raw"))) {
    cardTexts.set(`raw/${name}`, await readFile(path.join(root, "knowledge/raw", name), "utf8"));
  }
  const identities = [];
  for (const [rel, text] of cardTexts) {
    const identity = cardIdentity(text);
    if (identity !== null) identities.push({ rel, ...identity });
  }
  const claims = [];
  let uncited = 0;
  let own = 0;
  const skipped = () => `${uncited} sentences beside a cited one cite no card, and ${own} cited ones are the organization's own statement (not tried, not evaluated, its own first clean run); none of them is checked`;
  for (const name of await markdownIn(path.join(root, "knowledge/wiki"))) {
    const rel = `knowledge/wiki/${name}`;
    const found = extractClaimsWithStats(rel, await readFile(path.join(root, rel), "utf8"));
    claims.push(...found.claims);
    uncited += found.uncited;
    own += found.own;
  }
  const input = workflowInput({ today, claims, cardTexts, superseded: supersededCards(identities) });

  if (frames !== null) {
    // One file of text per claim, outside the repository, and a small list for the workflow:
    // the workflow is given paths and hashes, so nothing long is ever copied by hand or by a model.
    const dir = path.resolve(frames);
    await mkdir(dir, { recursive: true });
    for (const claim of input.claims) await writeFile(path.join(dir, `${claim.id}.txt`), claimFrame(claim, cardTexts));
    const list = input.claims.map((claim) => ({ id: claim.id, hash: claim.hash, stale: claim.stale, hasContext: Boolean(claim.context) }));
    process.stdout.write(`${JSON.stringify({ today: input.today, dir, claims: list })}\n`);
    console.error(`knowledge-claims: ${input.claims.length} claims written to ${dir}; ${skipped()}`);
  } else if (record === null) {
    process.stdout.write(`${JSON.stringify(input, null, 2)}\n`);
    // On stderr, so the JSON on stdout stays whole: what the check does not look at.
    console.error(`knowledge-claims: ${input.claims.length} claims; ${skipped()}`);
  } else {
    const parsed = JSON.parse(await readFile(path.resolve(record), "utf8"));
    const results = Array.isArray(parsed) ? parsed : parsed?.results;
    if (!Array.isArray(results)) throw new Error(`${record} holds neither an array nor { "results": [...] }`);
    // One result per claim, for the same text. An id is a page and a line, and an edit can put a
    // different claim on a line that already has a verdict, so the hash the workflow sends back
    // must match too: otherwise the old verdict would be counted for the new text.
    const byId = new Map();
    for (const result of results) {
      if (byId.has(result?.id)) throw new Error(`the results hold claim ${String(result?.id)} twice`);
      byId.set(result?.id, result);
    }
    const missing = input.claims.filter((claim) => !byId.has(claim.id));
    if (missing.length > 0) throw new Error(`${missing.length} of ${input.claims.length} claims have no verdict: the run did not finish, or a page changed after it`);
    const changed = input.claims.filter((claim) => byId.get(claim.id).hash !== claim.hash);
    if (changed.length > 0) throw new Error(`${changed.length} claims differ from the text that was checked: a page changed after the run, so run the check again`);
    if (byId.size > input.claims.length) throw new Error("the results name claims that are not on the wiki any more: run the check again");
    const counts = tally(input.claims.map((claim) => byId.get(claim.id)));
    // The date the run reported, not the day it is recorded: the check is only as fresh as its run.
    const checkedOn = isDate(parsed?.today) ? parsed.today : today;
    // Counted from the wiki as it is now, which the hash check above has just shown to be the wiki that was judged.
    const file = { checked_on: checkedOn, checked: counts.checked, partial: counts.partial, unsupported: counts.unsupported, not_checked_uncited: uncited, not_checked_own: own };
    await writeFile(path.join(root, "knowledge/claims-check.json"), `${JSON.stringify(file, null, 2)}\n`);
    console.log(`checked ${counts.checked}: ${counts.supported} supported, ${counts.partial} partial, ${counts.unsupported} unsupported`);
  }
} catch (error) {
  console.error(`knowledge-claims: ${error.message}`);
  process.exitCode = 3;
}
