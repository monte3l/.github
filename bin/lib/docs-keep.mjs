// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

/**
 * Sorts a repository's Markdown files against blueprint/docs-keep.json, for the
 * `docs: keep list` item of apply-repo-baseline.sh. A file is checked against
 * `notDocs`, then `leaving`, then `keep`; a file none of them names is unlisted,
 * which the item reports as drift. The tests cover this module, so the script
 * only reads its JSON answer.
 *
 * CLI: `node bin/lib/docs-keep.mjs REPO LIST.json` with the repository's file
 * paths on stdin, one per line. Prints `{ docs, kept, leaving, unlisted }`
 * (counts, and the unlisted paths) and exits 0; 2 on a usage or list error.
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/**
 * `**` crosses folders (and matches none), `*` and `?` stay inside one folder.
 * Every other character is literal.
 *
 * @param {string} glob
 * @returns {RegExp}
 */
export function globToRegExp(glob) {
  let out = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") {
      i++;
      if (glob[i + 1] === "/") {
        i++;
        out += "(?:.*/)?";
      } else {
        out += ".*";
      }
    } else if (c === "*") {
      out += "[^/]*";
    } else if (c === "?") {
      out += "[^/]";
    } else {
      out += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp(`^${out}$`);
}

/**
 * Checks the shape of the list, so a typo fails loudly instead of letting a
 * file through. Returns the problems, empty when the list is usable.
 *
 * @param {any} list
 * @returns {string[]}
 */
export function validateList(list) {
  const problems = [];
  if (!list || typeof list !== "object") return ["the list is not an object"];
  if (!Array.isArray(list.docs) || list.docs.length === 0) problems.push("docs: needs at least one pattern");
  const reasons = list.reasons && typeof list.reasons === "object" ? Object.keys(list.reasons) : [];
  if (reasons.length === 0) problems.push("reasons: needs at least one reason");
  const entries = (name, needReason) => {
    if (!Array.isArray(list[name])) {
      problems.push(`${name}: not a list`);
      return;
    }
    list[name].forEach((entry, i) => {
      const at = `${name}[${i}]`;
      if (!Array.isArray(entry.paths) || entry.paths.length === 0 || entry.paths.some((p) => typeof p !== "string" || !p)) {
        problems.push(`${at}: paths must be a non-empty list of patterns`);
      }
      if (typeof entry.why !== "string" || !entry.why.trim()) problems.push(`${at}: needs a why`);
      if (entry.repos !== undefined && (!Array.isArray(entry.repos) || entry.repos.length === 0)) {
        problems.push(`${at}: repos, when given, must be a non-empty list`);
      }
      if (needReason && !reasons.includes(entry.reason)) problems.push(`${at}: reason ${JSON.stringify(entry.reason)} is not in reasons`);
    });
  };
  entries("notDocs", false);
  entries("keep", true);
  const leaving = list.leaving;
  if (leaving !== undefined) {
    if (typeof leaving?.why !== "string" || !leaving.why.trim()) problems.push("leaving: needs a why");
    for (const [repo, files] of Object.entries(leaving?.files ?? {})) {
      if (!Array.isArray(files)) {
        problems.push(`leaving.files.${repo}: not a list`);
        continue;
      }
      // Exact paths only: a pattern would let a new decision record through.
      for (const file of files) if (typeof file !== "string" || /[*?]/.test(file)) problems.push(`leaving.files.${repo}: ${JSON.stringify(file)} is not an exact path`);
    }
  }
  return problems;
}

/**
 * @param {string[]} paths every file of the repository
 * @param {any} list the parsed docs-keep.json
 * @param {string} repo the repository name, without the owner
 * @returns {{ docs: number, kept: number, leaving: number, unlisted: string[] }}
 */
export function classify(paths, list, repo) {
  const applies = (entry) => entry.repos === undefined || entry.repos.includes(repo);
  const matcher = (entries) => {
    const res = entries.filter(applies).flatMap((entry) => entry.paths.map(globToRegExp));
    return (p) => res.some((re) => re.test(p));
  };
  const isDoc = matcher([{ paths: list.docs }]);
  const notDoc = matcher(list.notDocs);
  const keep = matcher(list.keep);
  const leaving = new Set(list.leaving?.files?.[repo] ?? []);
  const result = { docs: 0, kept: 0, leaving: 0, unlisted: [] };
  for (const p of paths) {
    if (!p || !isDoc(p) || notDoc(p)) continue;
    result.docs++;
    if (leaving.has(p)) result.leaving++;
    else if (keep(p)) result.kept++;
    else result.unlisted.push(p);
  }
  result.unlisted.sort();
  return result;
}

function main(argv) {
  const [repo, listPath] = argv;
  if (!repo || !listPath) {
    process.stderr.write("usage: docs-keep.mjs REPO LIST.json < paths\n");
    return 2;
  }
  let list;
  try {
    list = JSON.parse(readFileSync(listPath, "utf8"));
  } catch (error) {
    process.stderr.write(`docs-keep: cannot read ${listPath}: ${error.message}\n`);
    return 2;
  }
  const problems = validateList(list);
  if (problems.length > 0) {
    process.stderr.write(`docs-keep: ${listPath} is not valid:\n${problems.map((p) => `  ${p}\n`).join("")}`);
    return 2;
  }
  const paths = readFileSync(0, "utf8").split("\n");
  process.stdout.write(`${JSON.stringify(classify(paths, list, repo))}\n`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) process.exitCode = main(process.argv.slice(2));
