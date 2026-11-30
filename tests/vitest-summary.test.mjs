// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// The Vitest job-summary reporter starter (blueprint/files/vitest-summary.mjs):
// what it reports, how nested runs fold into one block, and that its Markdown
// follows m3l-design. Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import Reporter, { STATUS, collect, collectCoverage, render } from "../blueprint/files/vitest-summary.mjs";

const ENV_KEYS = [
  "GITHUB_STEP_SUMMARY",
  "VITEST_SUMMARY_NESTED_DIR",
  "VITEST_SUMMARY_LABEL",
  "GITHUB_WORKSPACE",
  "GITHUB_SERVER_URL",
  "GITHUB_REPOSITORY",
  "GITHUB_SHA",
];
const LINK_ENV = {
  GITHUB_WORKSPACE: "/ws",
  GITHUB_SERVER_URL: "https://github.com",
  GITHUB_REPOSITORY: "monte3l/demo",
  GITHUB_SHA: "abc123",
};

/** A `TestCase` as far as the reporter reads one. */
function test(name, state, extra = {}) {
  return {
    fullName: name,
    location: extra.noLocation ? undefined : { line: extra.line ?? 7, column: 1 },
    options: { mode: extra.mode ?? "run", retry: extra.retry },
    result: () => ({ state, errors: extra.errors }),
    diagnostic: () => ({ duration: extra.ms ?? 10, flaky: extra.flaky ?? false, retryCount: extra.retryCount ?? 0 }),
  };
}

/** A `TestModule` as far as the reporter reads one. */
function mod(file, tests, extra = {}) {
  return {
    moduleId: `/ws/${file}`,
    relativeModuleId: file,
    diagnostic: () => ({ duration: extra.ms ?? 100 }),
    errors: () => extra.errors ?? [],
    children: { allTests: () => tests[Symbol.iterator]() },
  };
}

function run(modules, { unhandled = [], reason = "passed", coverage = null, label = "unit" } = {}) {
  return collect(modules, unhandled, reason, {
    label,
    project: "demo",
    startedAt: 1000,
    endedAt: 2420,
    coverage,
  });
}

const green = () => run([mod("a.test.ts", [test("a > works", "passed"), test("a > also", "passed")])]);

describe("what a run reports", () => {
  it("shows one status table and nothing else for a clean run", () => {
    const out = render(green());
    assert.match(out, /^### Tests · unit\n/);
    assert.match(out, /\| ✓ \*\*Passed\*\* \| 1 \| 2 \| 0 \| 0 \| 0 \| 1\.42 s \|/);
    assert.doesNotMatch(out, /\[!/);
    assert.doesNotMatch(out, /Failures|#### /);
  });

  it("links each failure to its line and strips colour codes from the diff", () => {
    const failing = test("math > adds", "failed", {
      line: 12,
      errors: [{ message: "expected 3 to be 4", diff: "\u001b[32m- Expected\u001b[39m\n+ Received" }],
    });
    const out = render(run([mod("src/math.test.ts", [failing])], { reason: "failed" }), LINK_ENV);
    assert.match(out, /✕ \*\*Failed\*\*/);
    assert.match(out, /> \[!WARNING\]\n> 1 test failed\./);
    assert.match(
      out,
      /#### \[`src\/math\.test\.ts:12`\]\(https:\/\/github\.com\/monte3l\/demo\/blob\/abc123\/src\/math\.test\.ts#L12\) › `math > adds`/,
    );
    assert.match(out, /```diff\nexpected 3 to be 4\n\n- Expected\n\+ Received\n```/);
    assert.doesNotMatch(out, /\u001b/);
  });

  it("takes the line of a failure from its stack when Vitest gives no location", () => {
    // Vitest sets `test.location` only with `includeTaskLocation`.
    const failing = test("math > adds", "failed", {
      noLocation: true,
      errors: [
        {
          message: "boom",
          stacks: [
            { file: "/ws/node_modules/lib.js", line: 3 },
            { file: "/ws/src/math.test.ts", line: 31 },
          ],
        },
      ],
    });
    const out = render(run([mod("src/math.test.ts", [failing])], { reason: "failed" }), LINK_ENV);
    assert.match(out, /\[`src\/math\.test\.ts:31`\]\(.*\/src\/math\.test\.ts#L31\)/);
  });

  it("names a file as plain code when it is outside the workspace", () => {
    const failing = test("t", "failed", { errors: [{ message: "boom" }] });
    const out = render(run([mod("a.test.ts", [failing])], { reason: "failed" }), {
      ...LINK_ENV,
      GITHUB_WORKSPACE: "/elsewhere",
    });
    assert.match(out, /#### `a\.test\.ts:7` › `t`/);
    assert.doesNotMatch(out, /\]\(https/);
  });

  it("cuts a long error and a long list of failures", () => {
    const long = Array.from({ length: 40 }, (_, i) => `line ${i}`).join("\n");
    const many = Array.from({ length: 23 }, (_, i) =>
      test(`t${i}`, "failed", { errors: [{ message: i === 0 ? long : "x" }] }),
    );
    const out = render(run([mod("a.test.ts", many)], { reason: "failed" }));
    assert.match(out, /\.\.\. 20 more lines/);
    assert.equal(out.match(/^#### /gm).length, 20);
    assert.match(out, /3 more failures are in the job log\./);
  });

  it("keeps a test name with a backslash and a pipe inside its table cell", () => {
    // `a\|b` escaped as `a\\|b` would end the cell at the pipe.
    const data = run([mod("a.test.ts", [test("a\\|b | c", "skipped")])]);
    const out = render(data);
    const row = out.split("\n").find((line) => line.includes("a.test.ts:7"));
    assert.match(row, /^\| `a\\∣b ∣ c` \| `a\.test\.ts:7` \| ⓘ \*\*Skipped\*\* \|$/);
    assert.equal(row.split("|").length, 5, "three cells between the outer pipes");
  });

  it("lists errors that belong to no test, and a file that failed to load", () => {
    const broken = mod("b.test.ts", [], { errors: [{ message: "SyntaxError: nope" }] });
    const out = render(
      run([broken], { reason: "failed", unhandled: [{ name: "Unhandled Rejection", message: "late" }] }),
    );
    assert.match(out, /2 errors outside a test\./);
    assert.match(out, /#### Error in `b\.test\.ts`/);
    assert.match(out, /#### Error in `Unhandled Rejection`/);
  });

  it("names skipped, todo and flaky tests, and the slowest ones", () => {
    const data = run([
      mod("a.test.ts", [
        test("slow one", "passed", { ms: 900 }),
        test("flaky one", "passed", { flaky: true, retryCount: 1, retry: 2 }),
        test("skipped one", "skipped"),
        test("todo one", "skipped", { mode: "todo" }),
      ]),
    ]);
    const out = render(data);
    // Tests counts the ones that ran (the slow and the flaky one).
    assert.match(out, /\| 1 \| 2 \| 1 \| 1 \| 1 \| 1\.42 s \|/);
    assert.match(out, /<summary>Slowest 2 tests<\/summary>/);
    assert.match(out, /<summary>Slowest 1 file<\/summary>/);
    assert.match(out, /\| `slow one` \| `a\.test\.ts:7` \| 0\.90 s \|/);
    assert.match(out, /<summary>Skipped and todo \(2\)<\/summary>/);
    assert.match(out, /\| `skipped one` \| `a\.test\.ts:7` \| ⓘ \*\*Skipped\*\* \|/);
    assert.match(out, /\| `todo one` \| `a\.test\.ts:7` \| ⓘ \*\*Todo\*\* \|/);
    assert.match(out, /<summary>⚠︎ \*\*Flaky\*\* \(1\)<\/summary>/);
    assert.match(out, /\| `flaky one` \| `a\.test\.ts:7` \| 1 of 2 \|/);
  });

  it("keeps only the slowest five", () => {
    const tests = Array.from({ length: 9 }, (_, i) => test(`t${i}`, "passed", { ms: i * 10 }));
    const out = render(run([mod("a.test.ts", tests)]));
    assert.match(out, /Slowest 5 tests/);
    assert.match(out, /`t8`/);
    assert.doesNotMatch(out, /`t3`/);
  });

  it("drops the details, not the table, when the report is too large", () => {
    const tests = Array.from({ length: 4000 }, (_, i) => test(`skipped ${"x".repeat(300)} ${i}`, "skipped"));
    const data = run([mod("a.test.ts", tests)]);
    data.skippedTests = Array.from({ length: 4000 }, () => ({
      name: "n".repeat(400),
      file: "f".repeat(400),
      kind: "skipped",
    }));
    data.nested = Array.from({ length: 4000 }, () => ({
      reason: "failed",
      project: "p",
      passed: 1,
      failed: 0,
      durationMs: 1,
      failures: [],
      errors: [{ title: "e".repeat(400), text: "t".repeat(400) }],
    }));
    const out = render(data);
    assert.ok(Buffer.byteLength(out) < 900 * 1024);
    assert.match(out, /The details are left out because the report is too large\./);
    assert.match(out, /\| ✓ \*\*Passed\*\* \|/);
  });
});

describe("coverage", () => {
  const fileMap = (entries) => ({
    getCoverageSummary: () => ({ toJSON: () => pcts(90, 90, 90, 90) }),
    files: () => Object.keys(entries),
    fileCoverageFor: (file) => ({ toSummary: () => ({ toJSON: () => entries[file] }) }),
  });
  const pcts = (lines, statements, functions, branches) => ({
    lines: { pct: lines },
    statements: { pct: statements },
    functions: { pct: functions },
    branches: { pct: branches },
  });
  const thresholds = { lines: 90, statements: 90, functions: 80, branches: 80, perFile: true };

  it("adds four columns and marks a metric under its floor", () => {
    const map = {
      ...fileMap({}),
      getCoverageSummary: () => ({ toJSON: () => pcts(95.04, 78.4, 90, 81) }),
    };
    const coverage = collectCoverage(map, thresholds, (f) => f);
    const out = render(run([mod("a.test.ts", [test("t", "passed")])], { coverage }));
    assert.match(out, /\| Lines \| Statements \| Functions \| Branches \|/);
    assert.match(out, /\| 95\.0 % \| ⚠︎ \*\*78\.4 %\*\* \(floor 90\.0 %\) \| 90\.0 % \| 81\.0 % \|/);
  });

  it("does not call a run Passed when its coverage gate failed", () => {
    const map = { ...fileMap({}), getCoverageSummary: () => ({ toJSON: () => pcts(50, 50, 50, 50) }) };
    const coverage = collectCoverage(map, thresholds, (f) => f);
    const out = render(run([mod("a.test.ts", [test("t", "passed")])], { coverage }));
    assert.match(out, /\| ⚠︎ \*\*Below threshold\*\* \| 1 \|/);
    assert.doesNotMatch(out, /\*\*Passed\*\*/);
  });

  it("keeps Passed when coverage meets every floor", () => {
    const map = { ...fileMap({}), getCoverageSummary: () => ({ toJSON: () => pcts(95, 95, 95, 95) }) };
    const coverage = collectCoverage(map, thresholds, (f) => f);
    assert.match(render(run([mod("a.test.ts", [test("t", "passed")])], { coverage })), /✓ \*\*Passed\*\*/);
  });

  it("lists the files under the per-file floor, worst first", () => {
    const map = fileMap({
      "/ws/src/ok.ts": pcts(100, 100, 100, 100),
      "/ws/src/mild.ts": pcts(85, 100, 100, 100),
      "/ws/src/bad.ts": pcts(40, 100, 100, 70),
    });
    const coverage = collectCoverage(map, thresholds, (f) => path.relative("/ws", f));
    assert.deepEqual(
      coverage.below.map((row) => row.file),
      ["src/bad.ts", "src/mild.ts"],
    );
    const out = render(run([mod("a.test.ts", [test("t", "passed")])], { coverage }));
    assert.match(out, /<summary>⚠︎ \*\*Below threshold\*\* per file \(2\)<\/summary>/);
    assert.match(out, /\| `src\/bad\.ts` \| ⚠︎ \*\*40\.0 %\*\* \| 100\.0 % \| 100\.0 % \| ⚠︎ \*\*70\.0 %\*\* \|/);
  });

  it("has no coverage columns without a coverage map", () => {
    assert.equal(collectCoverage(undefined, thresholds, (f) => f), null);
    assert.doesNotMatch(render(green()), /Lines/);
  });
});

describe("m3l-design", () => {
  const busy = () => {
    const data = run(
      [
        mod("a.test.ts", [
          test("fails", "failed", { errors: [{ message: "no", diff: "- a\n+ b" }] }),
          test("slow", "passed", { ms: 500 }),
          test("flaky", "passed", { flaky: true, retryCount: 1 }),
          test("skipped", "skipped"),
          test("todo", "skipped", { mode: "todo" }),
        ]),
      ],
      { reason: "failed" },
    );
    data.nested = [{ ...green(), reason: "failed", failures: [], errors: [] }];
    data.coverage = {
      totals: { lines: 50, statements: 50, functions: 50, branches: 50 },
      floors: { lines: 90 },
      perFile: true,
      below: [{ file: "src/x.ts", pcts: { lines: 50, statements: 50, functions: 50, branches: 50 }, miss: ["lines"] }],
    };
    return render(data, LINK_ENV);
  };

  it("uses at most one alert and never a caution", () => {
    const out = busy();
    assert.equal((out.match(/> \[!/g) ?? []).length, 1);
    assert.doesNotMatch(out, /\[!CAUTION\]/);
  });

  it("has no italics, no underline and no emoji", () => {
    const out = busy();
    const prose = out.replace(/```[\s\S]*?```/g, "").replace(/`[^`]*`/g, "");
    assert.doesNotMatch(prose, /(^|[^*\w])\*[^*\s][^*]*\*([^*]|$)/m, "an italic *x*");
    assert.doesNotMatch(prose, /(^|\W)_[^_\s][^_]*_(\W|$)/m, "an italic _x_");
    assert.doesNotMatch(prose, /<u>/);
    assert.doesNotMatch(out, /\p{Emoji_Presentation}|️/u);
  });

  it("pairs every status word with its own glyph", () => {
    const out = busy();
    for (const { glyph, word } of Object.values(STATUS)) {
      for (const match of out.matchAll(new RegExp(`\\*\\*${word}\\*\\*`, "g"))) {
        assert.equal(out.slice(match.index - glyph.length - 1, match.index), `${glyph} `, word);
      }
    }
  });

  it("gives each status a distinct shape", () => {
    const shapes = new Set(["passed", "failed", "skipped"].map((key) => STATUS[key].glyph));
    shapes.add(STATUS.interrupted.glyph);
    assert.equal(shapes.size, 4);
  });

  it("right-aligns every number column", () => {
    const out = busy();
    const tables = out.split("\n\n").filter((block) => /^\| .* \|\n\| [-: |]+ \|/.test(block));
    assert.ok(tables.length >= 4);
    for (const block of tables) {
      const [header, rule] = block.split("\n");
      const names = header.split("|").slice(1, -1).map((s) => s.trim());
      const aligns = rule.split("|").slice(1, -1).map((s) => s.trim());
      names.forEach((name, i) => {
        if (/^(Files|Tests|Skipped|Todo|Flaky|Duration|Lines|Statements|Functions|Branches|Retries)$/.test(name)) {
          assert.equal(aligns[i], "---:", `${name} is right-aligned`);
        }
      });
    }
  });
});

describe("the reporter in a job", () => {
  let dir;
  let saved;
  beforeEach(() => {
    saved = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
    for (const key of ENV_KEYS) delete process.env[key];
    dir = mkdtempSync(path.join(tmpdir(), "vsum-"));
  });
  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    rmSync(dir, { recursive: true, force: true });
  });

  const ctx = (root, extra = {}) => ({ config: { root, configFile: path.join(root, "vitest.config.ts"), ...extra } });
  const finish = (reporter, modules, reason = "passed") => reporter.onTestRunEnd(modules, [], reason);
  const scratch = () => readdirSync(tmpdir()).filter((name) => name.startsWith("vitest-summary-"));

  it("does nothing when GITHUB_STEP_SUMMARY is unset", () => {
    const before = scratch();
    const reporter = new Reporter();
    reporter.onInit(ctx("/ws"));
    finish(reporter, [mod("a.test.ts", [test("t", "passed")])]);
    assert.equal(process.env.VITEST_SUMMARY_NESTED_DIR, undefined);
    assert.deepEqual(scratch(), before);
  });

  it("appends one labelled block and gives the environment back", () => {
    const summary = path.join(dir, "summary.md");
    writeFileSync(summary, "earlier step\n");
    process.env.GITHUB_STEP_SUMMARY = summary;
    const reporter = new Reporter({ label: "unit + coverage" });
    reporter.onInit(ctx("/ws"));
    assert.notEqual(process.env.GITHUB_STEP_SUMMARY, summary, "children are sent to a scratch file");
    assert.ok(process.env.VITEST_SUMMARY_NESTED_DIR);
    const scratchDir = process.env.VITEST_SUMMARY_NESTED_DIR;
    finish(reporter, [mod("a.test.ts", [test("t", "passed")])]);
    const text = readFileSync(summary, "utf8");
    assert.ok(text.startsWith("earlier step\n### Tests · unit + coverage\n"));
    assert.equal(process.env.GITHUB_STEP_SUMMARY, summary);
    assert.equal(process.env.VITEST_SUMMARY_NESTED_DIR, undefined);
    assert.equal(existsSync(scratchDir), false);
  });

  it("takes the label from the config file name, then falls back to tests", () => {
    for (const [file, label] of [
      ["vitest.e2e.config.ts", "e2e"],
      ["vitest.config.ts", "tests"],
    ]) {
      const summary = path.join(dir, `${label}.md`);
      process.env.GITHUB_STEP_SUMMARY = summary;
      const reporter = new Reporter();
      reporter.onInit({ config: { root: "/ws", configFile: `/ws/${file}` } });
      finish(reporter, [mod("a.test.ts", [test("t", "passed")])]);
      assert.match(readFileSync(summary, "utf8"), new RegExp(`### Tests \\u00B7 ${label}\\n`));
    }
  });

  it("folds nested runs into the top-level block and never writes to the summary itself", () => {
    const summary = path.join(dir, "summary.md");
    process.env.GITHUB_STEP_SUMMARY = summary;
    const top = new Reporter({ label: "e2e" });
    top.onInit(ctx("/ws"));

    // Two Vitest processes started by a test: they inherit the environment.
    const nestedPass = new Reporter({ label: "x" });
    nestedPass.onInit(ctx("/tmp/generated-a"));
    finish(nestedPass, [mod("ok.test.ts", [test("t", "passed")])]);
    const nestedFail = new Reporter({ label: "x" });
    nestedFail.onInit(ctx("/tmp/generated-b"));
    finish(
      nestedFail,
      [mod("no.test.ts", [test("breaks", "failed", { errors: [{ message: "inner failure" }] })])],
      "failed",
    );
    assert.equal(existsSync(summary), false, "a nested run leaves the real summary alone");

    finish(top, [mod("e2e.test.ts", [test("t", "passed")])]);
    const text = readFileSync(summary, "utf8");
    assert.equal(text.match(/^### Tests/gm).length, 1);
    assert.match(text, /<summary>Nested runs \(2\)<\/summary>/);
    assert.match(text, /\| ✓ \*\*Passed\*\* \| `generated-a` \| 1 \|/);
    assert.match(text, /\| ✕ \*\*Failed\*\* \| `generated-b` \| 1 \|/);
    assert.match(text, /#### `generated-b` › `no\.test\.ts:7` › `breaks`/);
    assert.match(text, /inner failure/);
  });

  it("reports a failure of its own as a warning on stderr, not a crash", () => {
    process.env.GITHUB_STEP_SUMMARY = path.join(dir, "missing-dir", "summary.md");
    const reporter = new Reporter();
    reporter.onInit(ctx("/ws"));
    const write = process.stderr.write;
    let seen = "";
    process.stderr.write = (chunk) => ((seen += chunk), true);
    try {
      finish(reporter, [mod("a.test.ts", [test("t", "passed")])]);
    } finally {
      process.stderr.write = write;
    }
    assert.match(seen, /vitest-summary: could not write the report/);
    assert.equal(process.env.VITEST_SUMMARY_NESTED_DIR, undefined);
  });
});
