#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

/**
 * Reports the Confluence pages under one page that nobody has edited or reviewed lately (tracker: M3L-292).
 *
 *   node bin/confluence-freshness.mjs --space NAME --root TITLE [--max-age DAYS] [--today YYYY-MM-DD]
 *
 * Decision records left the repositories for the owners' private Confluence space, so the docs kit's check,
 * which dates a page by its last commit, no longer sees them. This reads every current page below the page
 * titled TITLE in the space named NAME, and judges each by the rules in `lib/confluence-freshness.mjs`: the
 * newer of its last edit and its `reviewed` date, against 180 days. The report is Markdown on standard output,
 * for `.github/workflows/confluence-freshness.yml` to put in an issue. It names no page, only links by ID,
 * because the issue is public and the pages are not.
 *
 * Environment:
 *   CONFLUENCE_API    the site's API root, without `/wiki`: `https://api.atlassian.com/ex/confluence/CLOUD-ID`
 *                     for a token with scopes, `https://SITE.atlassian.net` for one without
 *   CONFLUENCE_EMAIL  the email of the account the token belongs to
 *   CONFLUENCE_TOKEN  a read-only API token. With scopes it needs read:space:confluence,
 *                     read:page:confluence and read:hierarchical-content:confluence
 *
 * Read-only: every call is a GET. Exit codes: 0 every page is fresh, 1 a page needs a look, 2 usage or a
 * missing variable, 3 a call failed or the space or page was not found exactly once.
 */
import { realpathSync } from "node:fs";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { DEFAULT_MAX_AGE_DAYS, freshnessFindings, isDate, renderReport, reviewedOf } from "./lib/confluence-freshness.mjs";

const USAGE = "usage: node bin/confluence-freshness.mjs --space NAME --root TITLE [--max-age DAYS] [--today YYYY-MM-DD]";

export class CallError extends Error {}

/** @param {string[]} argv */
function parseArgs(argv) {
  const options = { space: null, root: null, maxAge: DEFAULT_MAX_AGE_DAYS, today: null };
  for (let i = 0; i < argv.length; i += 2) {
    const [name, value] = [argv[i], argv[i + 1]];
    if (value === undefined || value.startsWith("--")) return { error: `${name} needs a value` };
    if (name === "--space") options.space = value;
    else if (name === "--root") options.root = value;
    else if (name === "--max-age") {
      if (!/^[1-9]\d*$/.test(value)) return { error: `--max-age must be a positive whole number of days, got "${value}"` };
      options.maxAge = Number(value);
    } else if (name === "--today") {
      if (!isDate(value)) return { error: `--today must be a date written YYYY-MM-DD, got "${value}"` };
      options.today = value;
    } else return { error: `cannot use "${name}"` };
  }
  if (!options.space || !options.root) return { error: "--space and --root are required" };
  return options;
}

/**
 * A client for the v2 API that follows `_links.next`, retries a 429 or a 5xx a few times, and never logs a
 * response body: a body holds page titles, and the run log is public.
 *
 * @param {{ api: string, email: string, token: string, fetch: typeof fetch, sleep: (ms: number) => Promise<void> }} io
 */
export function client({ api, email, token, fetch: fetchImpl, sleep }) {
  const root = api.replace(/\/+$/, "");
  const headers = { Authorization: `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`, Accept: "application/json" };
  async function get(pathAndQuery) {
    const url = `${root}${pathAndQuery}`;
    const shown = pathAndQuery.split("?")[0];
    for (let attempt = 1; ; attempt += 1) {
      let response;
      try {
        response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(30_000) });
      } catch (error) {
        if (attempt < 3) {
          await sleep(2_000 * attempt);
          continue;
        }
        throw new CallError(`GET ${shown} failed: ${error.name}`);
      }
      if ((response.status === 429 || response.status >= 500) && attempt < 3) {
        await response.body?.cancel();
        const after = Number(response.headers.get("retry-after"));
        await sleep(Math.min(Number.isFinite(after) && after > 0 ? after * 1000 : 2_000 * attempt, 30_000));
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel();
        throw new CallError(`GET ${shown} answered ${response.status}`);
      }
      try {
        return await response.json();
      } catch (error) {
        throw new CallError(`GET ${shown} answered with a body that is not JSON (${error.name})`);
      }
    }
  }
  /** Every result of a list, following `_links.next` (a path that starts with `/wiki`). */
  async function all(pathAndQuery) {
    const results = [];
    let next = pathAndQuery;
    let base = null;
    while (next) {
      const page = await get(next);
      results.push(...(page.results ?? []));
      base ??= page._links?.base ?? null;
      next = page._links?.next ?? null;
    }
    return { results, base };
  }
  return { get, all };
}

// The v2 API reference (the OpenAPI document behind
// https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-descendants/) gives `depth` a maximum of 10.
const MAX_DEPTH = 10;
// Every hierarchical type has its own descendants endpoint, and any of them can hold pages.
const TREE_TYPES = new Set(["page", "folder", "whiteboard", "database", "embed"]);

/**
 * Every current page below a page, through folders and the other content types too. One call returns at most
 * ten levels, so an item at the tenth level is asked for its own descendants.
 */
async function pagesBelow(api, type, id) {
  const { results } = await api.all(`/wiki/api/v2/${type}s/${encodeURIComponent(id)}/descendants?limit=250&depth=${MAX_DEPTH}`);
  const pages = [];
  for (const item of results) {
    if (item.type === "page" && item.status === "current") pages.push(item.id);
    if (item.depth === MAX_DEPTH && TREE_TYPES.has(item.type)) pages.push(...(await pagesBelow(api, item.type, item.id)));
  }
  return pages;
}

/**
 * @param {string[]} argv the arguments after the script name
 * @param {{ env?: Record<string, string | undefined>, fetch?: typeof fetch, out?: (t: string) => void,
 *   err?: (t: string) => void, now?: () => string, sleep?: (ms: number) => Promise<void> }} [io] injected by tests
 * @returns {Promise<number>} the exit code
 */
export async function run(argv, io = {}) {
  const env = io.env ?? process.env;
  const out = io.out ?? ((text) => process.stdout.write(text));
  const err = io.err ?? ((text) => process.stderr.write(`${text}\n`));
  const options = parseArgs(argv);
  if ("error" in options) {
    err(`confluence-freshness: ${options.error}`);
    err(USAGE);
    return 2;
  }
  const missing = ["CONFLUENCE_API", "CONFLUENCE_EMAIL", "CONFLUENCE_TOKEN"].filter((name) => !env[name]);
  if (missing.length > 0) {
    err(`confluence-freshness: ${missing.join(", ")} not set`);
    return 2;
  }
  const today = options.today ?? (io.now ?? (() => new Date().toISOString().slice(0, 10)))();
  const api = client({
    api: env.CONFLUENCE_API,
    email: env.CONFLUENCE_EMAIL,
    token: env.CONFLUENCE_TOKEN,
    fetch: io.fetch ?? fetch,
    sleep: io.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))),
  });
  try {
    const spaces = await api.all("/wiki/api/v2/spaces?limit=250");
    const space = spaces.results.filter((s) => s.name === options.space);
    if (space.length !== 1) throw new CallError(`${space.length} spaces have the name given to --space, expected 1`);
    if (!spaces.base) throw new CallError("the space list gave no site URL (_links.base)");
    const roots = await api.all(
      `/wiki/api/v2/spaces/${encodeURIComponent(space[0].id)}/pages?title=${encodeURIComponent(options.root)}&status=current&limit=250`,
    );
    if (roots.results.length !== 1) throw new CallError(`${roots.results.length} current pages have the title given to --root, expected 1`);
    const ids = [...new Set(await pagesBelow(api, "page", roots.results[0].id))];
    // A token that can see the root but none of the pages below (a restriction, a missing scope) would
    // otherwise read as "every page is fresh" and close the issue.
    if (ids.length === 0) throw new CallError("no current page below the page given to --root");
    const pages = [];
    for (const id of ids) {
      const page = await api.get(`/wiki/api/v2/pages/${encodeURIComponent(id)}?body-format=storage`);
      const property = await api.get(`/wiki/api/v2/pages/${encodeURIComponent(id)}/properties?key=reviewed`);
      const edited = String(page.version?.createdAt ?? "").slice(0, 10);
      if (!isDate(edited)) throw new CallError(`page ${id} has no version date`);
      const found = (property.results ?? []).find((p) => p.key === "reviewed");
      pages.push({ id, edited, reviewed: reviewedOf({ property: found ? found.value : undefined, storage: page.body?.storage?.value }) });
    }
    const findings = freshnessFindings({ pages, today, maxAgeDays: options.maxAge });
    out(renderReport({ findings, checked: pages.length, maxAgeDays: options.maxAge, base: spaces.base }));
    return findings.length > 0 ? 1 : 0;
  } catch (error) {
    if (!(error instanceof CallError)) throw error;
    err(`confluence-freshness: ${error.message}`);
    return 3;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = await run(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`confluence-freshness: ${error.name}\n`);
    process.exitCode = 3;
  }
}
