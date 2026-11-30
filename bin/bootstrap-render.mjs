#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

/**
 * Renders what a new repository starts with, for `bin/new-repo.sh`. Talks to no server.
 *
 *   node bin/bootstrap-render.mjs NAME --out DIR  [--kind K] [--claude] [--private] [--docs]
 *   node bin/bootstrap-render.mjs NAME --scan DIR [--kind K] [--claude] [--private] [--docs]
 *
 * --out writes the files into DIR (and touches nothing else) and prints one JSON object:
 * `{ written, left, unfilled, gated, blocking, problems, todo, orgSecrets, project, syncEntry }`.
 * `problems` is what is wrong with the render itself (a release manifest that does not match its
 * config), as opposed to `unfilled`, the placeholders a person writes over.
 *
 * --scan writes nothing. It reads DIR as it is now, after a person has filled the documents, and
 * prints `{ gated, unfilled, blocking, missing, project, syncEntry }`: `unfilled` lists every starter
 * that still holds a placeholder, `blocking` those of them that are gated (or gone), `missing` the
 * files this render would have written that DIR lacks, which is what a different set of flags looks like.
 *
 * Exit codes: 0 done, 2 usage or an input that is wrong (an unknown kind, a project that is not in
 * projects.json), 3 a file could not be read or written.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { leftovers, renderBootstrap } from "./lib/bootstrap.mjs";

const root = path.resolve(import.meta.dirname, "..");
const USAGE = "usage: node bin/bootstrap-render.mjs NAME (--out DIR | --scan DIR) [--kind K] [--claude] [--private] [--docs]";
const fail = (code, message) => {
  console.error(`bootstrap-render: ${message}`);
  process.exit(code);
};

const args = process.argv.slice(2);
let name = null;
let out = null;
let scan = null;
let kind;
let claude = false;
let isPrivate = false;
let docs = false;
const value = (i) => {
  const next = args[i + 1];
  if (next === undefined || next.startsWith("-")) fail(2, `${args[i]} needs a value\n${USAGE}`);
  return next;
};
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--out") out = value(i++);
  else if (args[i] === "--scan") scan = value(i++);
  else if (args[i] === "--kind") kind = value(i++);
  else if (args[i] === "--claude") claude = true;
  else if (args[i] === "--private") isPrivate = true;
  else if (args[i] === "--docs") docs = true;
  else if (args[i].startsWith("-")) fail(2, `cannot use "${args[i]}"\n${USAGE}`);
  else if (name === null) name = args[i];
  else fail(2, `one repository name only\n${USAGE}`);
}
if (name === null || (out === null) === (scan === null)) fail(2, USAGE);

const readJson = (rel) => JSON.parse(readFileSync(path.join(root, rel), "utf8"));
let result;
try {
  result = renderBootstrap({
    name,
    kind,
    claude,
    private: isPrivate,
    docs,
    bootstrap: readJson("blueprint/bootstrap.json"),
    projects: readJson("blueprint/projects.json"),
    designSystem: readJson("blueprint/design-system.json"),
    sync: readJson("blueprint/sync.json"),
    read: (rel) => readFileSync(path.join(root, rel), "utf8"),
  });
} catch (error) {
  fail(error.code === "ENOENT" ? 3 : 2, error.message);
}

if (scan !== null) {
  // A repository's files are as a person left them: read them again, never trust the render.
  const unfilled = [];
  const blocking = [];
  const missing = [];
  // Only a file that had a placeholder when rendered can still have one: the others are not read.
  const candidates = new Set(result.unfilled.map((entry) => entry.to));
  try {
    for (const file of result.files) {
      const target = path.join(scan, file.to);
      if (!existsSync(target)) {
        missing.push(file.to);
        if (result.gated.includes(file.to)) blocking.push({ to: file.to, found: ["the file is missing"] });
      } else if (candidates.has(file.to)) {
        const found = leftovers(readFileSync(target, "utf8"), file.to);
        if (found.length > 0) {
          unfilled.push({ to: file.to, found });
          if (result.gated.includes(file.to)) blocking.push({ to: file.to, found });
        }
      }
    }
  } catch (error) {
    fail(3, `could not read ${scan}: ${error.message}`);
  }
  console.log(JSON.stringify({ gated: result.gated, unfilled, blocking, missing, project: result.project, syncEntry: result.syncEntry }, null, 2));
  process.exit(0);
}

const written = [];
try {
  for (const file of result.files) {
    const target = path.join(out, file.to);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, file.text);
    written.push(file.to);
  }
} catch (error) {
  fail(3, `could not write ${out}: ${error.message}`);
}
console.log(JSON.stringify({ written, left: result.left, unfilled: result.unfilled, gated: result.gated, blocking: result.blocking, problems: result.problems, todo: result.todo, orgSecrets: result.orgSecrets, project: result.project, syncEntry: result.syncEntry }, null, 2));
