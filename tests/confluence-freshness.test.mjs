// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// The Confluence freshness check (tracker: M3L-292): the rules in bin/lib/confluence-freshness.mjs, and the CLI
// against a fake site served through an injected fetch. The report lands in a public issue, so the tests also
// hold that it never names a page.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { run } from "../bin/confluence-freshness.mjs";
import { freshnessFindings, renderReport, reviewedFromStorage, reviewedOf } from "../bin/lib/confluence-freshness.mjs";

const root = path.join(import.meta.dirname, "..");
const TODAY = "2026-12-13";

test("a page is stale when neither its last edit nor its review is within the limit", () => {
  const page = (id, edited, reviewed) => ({ id, edited, reviewed: reviewed ? { state: "valid", date: reviewed } : { state: "none" } });
  const findings = freshnessFindings({
    today: TODAY,
    pages: [page("1", "2026-12-01"), page("2", "2026-01-01"), page("3", "2026-01-01", "2026-11-01"), page("4", "2026-06-15")],
  });
  assert.deepEqual(findings, [
    { id: "2", kind: "STALE", detail: "last touched 2026-01-01 (last edit)" },
    { id: "4", kind: "STALE", detail: "last touched 2026-06-15 (last edit)" },
  ]);
  assert.deepEqual(freshnessFindings({ today: TODAY, pages: [page("4", "2026-06-15")], maxAgeDays: 181 }), []);
});

test("a review date that cannot be read, or lies in the future, is a finding of its own", () => {
  const findings = freshnessFindings({
    today: TODAY,
    pages: [
      { id: "10", edited: "2026-12-01", reviewed: { state: "invalid" } },
      { id: "9", edited: "2026-01-01", reviewed: { state: "valid", date: "2027-01-01" } },
    ],
  });
  assert.deepEqual(
    findings.map((f) => `${f.id} ${f.kind}`),
    ["9 FUTURE", "9 STALE", "10 INVALID"],
  );
});

test("the review date comes from the content property, else from a Page Properties row", () => {
  const macro = (row) =>
    `<p>x</p><ac:structured-macro ac:name="details" ac:schema-version="1"><ac:rich-text-body><table><tbody>${row}</tbody></table></ac:rich-text-body></ac:structured-macro>`;
  assert.equal(reviewedFromStorage(macro("<tr><th><p>Owner</p></th><td>x</td></tr><tr><th><p>Reviewed</p></th><td><p>2026-11-02</p></td></tr>")), "2026-11-02");
  assert.equal(reviewedFromStorage(macro('<tr><th><strong>Reviewed</strong></th><td><p><time datetime="2026-10-05" /></p></td></tr>')), "2026-10-05");
  assert.equal(reviewedFromStorage("<p>no macro</p>"), null);
  // Tags removed once can leave a new one behind: a nested one goes whole, and no angle bracket survives.
  assert.equal(reviewedFromStorage(macro("<tr><th>Reviewed</th><td><<b>script>x</td></tr>")), "x");
  assert.equal(reviewedFromStorage(macro("<tr><th><b>Reviewed</b></th><td>2026-11-02 &amp; later</td></tr>")), "2026-11-02 & later");
  assert.deepEqual(reviewedOf({ property: "2026-12-01", storage: macro("<tr><th>Reviewed</th><td>2020-01-01</td></tr>") }), { state: "valid", date: "2026-12-01" });
  assert.deepEqual(reviewedOf({ storage: macro("<tr><th>Reviewed</th><td>2020-01-01</td></tr>") }), { state: "valid", date: "2020-01-01" });
  assert.deepEqual(reviewedOf({ property: { date: "2026-12-01" } }), { state: "invalid" });
  assert.deepEqual(reviewedOf({ storage: macro("<tr><th>Reviewed</th><td>last week</td></tr>") }), { state: "invalid" });
  assert.deepEqual(reviewedOf({ storage: "" }), { state: "none" });
});

test("the report links each page by ID and names no title and no moving date", () => {
  const text = renderReport({
    findings: [{ id: "42", kind: "STALE", detail: "last touched 2026-01-01 (last edit)" }],
    checked: 3,
    maxAgeDays: 180,
    base: "https://example.atlassian.net/wiki",
  });
  assert.match(text, /^1 of 3 Confluence pages/);
  assert.match(text, /\| \[42\]\(https:\/\/example\.atlassian\.net\/wiki\/pages\/viewpage\.action\?pageId=42\) \| STALE \|/);
  assert.doesNotMatch(text, new RegExp(TODAY));
});

// A fake site: one space, a root page, two pages below it (one in a folder) and an archived one.
function site({ spaces, edited = {}, reviewed = {}, storage = {}, fail = {} } = {}) {
  const calls = [];
  const json = (body, status = 200) => ({ ok: status < 400, status, headers: new Headers(), json: async () => body });
  const routes = {
    "/wiki/api/v2/spaces?limit=250": {
      results: [{ id: "100", name: "Other" }],
      _links: { next: "/wiki/api/v2/spaces?limit=250&cursor=b", base: "https://example.atlassian.net/wiki" },
    },
    "/wiki/api/v2/spaces?limit=250&cursor=b": { results: spaces ?? [{ id: "200", name: "Monte3L Docs" }], _links: {} },
    "/wiki/api/v2/spaces/200/pages?title=Projects&status=current&limit=250": { results: [{ id: "1000", title: "Projects" }], _links: {} },
    "/wiki/api/v2/pages/1000/descendants?limit=250&depth=10": {
      results: [
        { id: "1001", type: "page", status: "current", depth: 1, title: "Secret decision A" },
        { id: "1002", type: "folder", status: "current", depth: 1, title: "Folder" },
        { id: "1003", type: "page", status: "current", depth: 2, title: "Secret decision B" },
        { id: "1004", type: "page", status: "archived", depth: 1, title: "Old" },
      ],
      _links: {},
    },
  };
  for (const id of ["1001", "1003"]) {
    routes[`/wiki/api/v2/pages/${id}?body-format=storage`] = {
      id,
      title: `Secret decision ${id}`,
      version: { createdAt: `${edited[id] ?? "2026-12-01"}T10:00:00.000Z` },
      body: { storage: { value: storage[id] ?? "<p>body</p>" } },
    };
    routes[`/wiki/api/v2/pages/${id}/properties?key=reviewed`] = { results: reviewed[id] ? [{ key: "reviewed", value: reviewed[id] }] : [] };
  }
  const fetchImpl = async (url, init) => {
    const pathAndQuery = url.replace("https://api.example/ex/confluence/c1", "");
    calls.push({ pathAndQuery, auth: init.headers.Authorization });
    if (fail[pathAndQuery]) return json({ message: "Secret decision in an error" }, fail[pathAndQuery]);
    return routes[pathAndQuery] ? json(routes[pathAndQuery]) : json({}, 404);
  };
  return { fetchImpl, calls };
}

const ENV = { CONFLUENCE_API: "https://api.example/ex/confluence/c1/", CONFLUENCE_EMAIL: "bot@example.com", CONFLUENCE_TOKEN: "t" };
const ARGS = ["--space", "Monte3L Docs", "--root", "Projects", "--today", TODAY];

async function cli(fake, args = ARGS, env = ENV) {
  let out = "";
  let err = "";
  const code = await run(args, { env, fetch: fake.fetchImpl, out: (t) => (out += t), err: (t) => (err += `${t}\n`), sleep: async () => {} });
  return { code, out, err };
}

test("every current page below the root is read, and fresh pages exit 0", async () => {
  const fake = site();
  const { code, out, err } = await cli(fake);
  assert.equal(code, 0, err);
  assert.match(out, /^0 of 2 Confluence pages/);
  assert.ok(fake.calls.every((c) => c.auth === `Basic ${Buffer.from("bot@example.com:t").toString("base64")}`));
  assert.ok(!fake.calls.some((c) => c.pathAndQuery.includes("1004")), "an archived page is not read");
});

test("a stale page exits 1 and is listed by link, never by title", async () => {
  const fake = site({ edited: { 1003: "2025-01-01" }, reviewed: { 1001: "2026-01-01" } });
  const { code, out } = await cli(fake);
  assert.equal(code, 1);
  assert.match(out, /^1 of 2 Confluence pages/);
  assert.match(out, /pageId=1003\) \| STALE \| last touched 2025-01-01 \(last edit\)/);
  assert.doesNotMatch(out, /Secret|Folder|Projects|Monte3L/);
});

test("a short --max-age reports every page, which is how a manual run proves the issue path", async () => {
  const { code, out } = await cli(site(), [...ARGS, "--max-age", "1"]);
  assert.equal(code, 1);
  assert.match(out, /^2 of 2 Confluence pages/);
});

test("an item ten levels down, of any tree type, is followed into its own descendants", async () => {
  const fake = site();
  const deep = fake.fetchImpl;
  const list = (results) => ({ ok: true, status: 200, headers: new Headers(), json: async () => ({ results, _links: {} }) });
  fake.fetchImpl = async (url, init) => {
    if (url.endsWith("/pages/1000/descendants?limit=250&depth=10")) {
      return list([
        { id: "1001", type: "page", status: "current", depth: 10 },
        { id: "1005", type: "whiteboard", status: "current", depth: 10 },
      ]);
    }
    if (url.endsWith("/pages/1001/descendants?limit=250&depth=10")) return list([]);
    if (url.endsWith("/whiteboards/1005/descendants?limit=250&depth=10")) return list([{ id: "1003", type: "page", status: "current", depth: 1 }]);
    return deep(url, init);
  };
  const { code, out } = await cli(fake);
  assert.equal(code, 0);
  assert.match(out, /^0 of 2 Confluence pages/);
});

test("a failed call exits 3 and its message names no title", async () => {
  const { code, err } = await cli(site({ fail: { "/wiki/api/v2/pages/1003/properties?key=reviewed": 403 } }));
  assert.equal(code, 3);
  assert.match(err, /GET \/wiki\/api\/v2\/pages\/1003\/properties answered 403/);
  assert.doesNotMatch(err, /Secret/);
});

test("a network error or a body that is not JSON exits 3 and names no title", async () => {
  for (const broken of [
    async () => {
      throw new TypeError("fetch failed for Secret decision");
    },
    async () => ({ ok: true, status: 200, headers: new Headers(), json: async () => JSON.parse("<html>Secret decision</html>") }),
  ]) {
    const fake = site();
    const inner = fake.fetchImpl;
    fake.fetchImpl = async (url, init) => (url.includes("/pages/1003?") ? broken() : inner(url, init));
    const { code, out, err } = await cli(fake);
    assert.equal(code, 3);
    assert.equal(out, "");
    assert.match(err, /GET \/wiki\/api\/v2\/pages\/1003 /);
    assert.doesNotMatch(err, /Secret/);
  }
});

test("no page below the root is a failure, never an all clear", async () => {
  const fake = site();
  const inner = fake.fetchImpl;
  fake.fetchImpl = async (url, init) =>
    url.endsWith("/pages/1000/descendants?limit=250&depth=10")
      ? { ok: true, status: 200, headers: new Headers(), json: async () => ({ results: [], _links: {} }) }
      : inner(url, init);
  const { code, err } = await cli(fake);
  assert.equal(code, 3);
  assert.match(err, /no current page below the page given to --root/);
});

test("a 429 is retried before it counts as a failure", async () => {
  const fake = site();
  let first = true;
  const inner = fake.fetchImpl;
  fake.fetchImpl = async (url, init) => {
    if (first && url.includes("/pages/1001?")) {
      first = false;
      return { ok: false, status: 429, headers: new Headers({ "retry-after": "1" }), json: async () => ({}) };
    }
    return inner(url, init);
  };
  assert.equal((await cli(fake)).code, 0);
});

test("a space name that matches no space, or two, exits 3", async () => {
  assert.equal((await cli(site({ spaces: [] }))).code, 3);
  assert.equal((await cli(site({ spaces: [{ id: "200", name: "Monte3L Docs" }, { id: "201", name: "Monte3L Docs" }] }))).code, 3);
});

test("usage and missing variables exit 2", async () => {
  assert.equal((await cli(site(), ["--space", "x"])).code, 2);
  assert.equal((await cli(site(), [...ARGS, "--max-age", "0"])).code, 2);
  assert.equal((await cli(site(), ARGS, { ...ENV, CONFLUENCE_TOKEN: "" })).code, 2);
});

test("the workflow gives the Confluence secrets to the report step alone, and the issue step none of them", () => {
  const workflow = readFileSync(path.join(root, ".github", "workflows", "confluence-freshness.yml"), "utf8");
  assert.match(workflow, /environment: confluence-read/);
  const steps = workflow.split(/\n {6}- /);
  const report = steps.find((s) => s.includes("id: report"));
  const issue = steps.find((s) => s.includes("upsert-issue.sh"));
  assert.ok(report && issue, "the report step and the issue step");
  assert.equal((workflow.match(/secrets\./g) ?? []).length, 2, "two secrets in the whole file");
  assert.equal((report.match(/secrets\.CONFLUENCE_(EMAIL|TOKEN)/g) ?? []).length, 2, "both in the report step");
  assert.match(report, /node bin\/confluence-freshness\.mjs/);
  assert.doesNotMatch(issue, /CONFLUENCE_|secrets\./);
  const environments = JSON.parse(readFileSync(path.join(root, ".github", "environments.json"), "utf8"));
  assert.ok(environments.environments["confluence-read"], "confluence-read is listed in .github/environments.json");
});
