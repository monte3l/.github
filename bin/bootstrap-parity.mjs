// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

/**
 * Parity for `blueprint/bootstrap.json`, run by the docs kit's `--check` (listed
 * in `docs.config.mjs` `parity`). It fails when the list of what a new
 * repository starts with stops matching what exists: a starter or a workflow
 * template that is neither listed nor excluded with a reason, an entry whose
 * source is missing or is not a file, two entries that write the same path, a
 * path that leaves the repository or lands in `.git`, a condition nobody
 * declared, a key nobody defined (a typo would otherwise turn a conditional
 * entry into an unconditional one), or a placeholder word the source does not
 * contain.
 *
 * `bin/new-repo.sh` reads this file to decide what to write, so a typo here
 * would quietly leave a file out of every new repository. A file that is
 * missing, or in a shape this module does not expect, is a problem it reports,
 * never a crash and never a pass.
 */
import { existsSync, statSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const WHERE = "blueprint/bootstrap.json";
const TOP_KEYS = new Set(["$comment", "kinds", "options", "orgSecrets", "starters", "templates", "generated", "excluded", "todos"]);
const ENTRY_KEYS = {
  starters: new Set(["from", "to", "substitute", "replace", "requires", "perKind", "todo", "gate"]),
  templates: new Set(["name", "requires", "todo"]),
  generated: new Set(["to", "what"]),
  excluded: new Set(["from", "reason"]),
  todos: new Set(["text", "requires"]),
};
const TOKENS = new Set(["repo", "site", "host", "subdomain", "date"]);
const WORD_RE = /^[a-z][a-z0-9-]*$/;

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isFile = (file) => existsSync(file) && statSync(file).isFile();

/** @param {string} dir @returns {Promise<string[]>} every file under dir, as paths relative to it (not .DS_Store) */
async function filesUnder(dir) {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) found.push(...(await filesUnder(path.join(dir, entry.name))).map((name) => `${entry.name}/${name}`));
    else if (entry.name !== ".DS_Store") found.push(entry.name);
  }
  return found.sort();
}

/** @param {string} text @returns {string[]} the {word} tokens in text that are not defined */
function unknownTokens(text) {
  return [...text.matchAll(/\{([a-z][a-z-]*)\}/g)].map((match) => match[1]).filter((token) => !TOKENS.has(token));
}

/** @param {unknown} value @returns {boolean} a relative path that stays inside the repository, and is not in `.git` */
function safePath(value) {
  if (typeof value !== "string" || value === "" || path.isAbsolute(value) || value.includes("\\")) return false;
  const parts = value.split("/");
  return parts.every((part) => part !== ".." && part !== "." && part !== "") && parts[0].toLowerCase() !== ".git";
}

export default async function parity({ root }) {
  const file = path.join(root, WHERE);
  if (!existsSync(file)) return [`${WHERE}: missing, and bin/new-repo.sh reads it`];
  let data;
  try {
    data = JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    return [`${WHERE}: ${error.message}`];
  }
  if (!isObject(data)) return [`${WHERE}: must be an object`];
  const problems = [];
  for (const key of Object.keys(data)) if (!TOP_KEYS.has(key)) problems.push(`${WHERE}: "${key}" is not a key (use ${[...TOP_KEYS].join(", ")})`);

  let sync;
  try {
    sync = JSON.parse(await readFile(path.join(root, "blueprint/sync.json"), "utf8"));
  } catch (error) {
    return [...problems, `blueprint/sync.json: cannot be read, so the templates cannot be checked: ${error.message}`];
  }
  const syncTemplates = isObject(sync) && isObject(sync.templates) ? sync.templates : {};

  const words = (key) => {
    if (!Array.isArray(data[key])) {
      problems.push(`${WHERE}: "${key}" must be an array`);
      return [];
    }
    for (const word of data[key]) if (typeof word !== "string" || !WORD_RE.test(word)) problems.push(`${WHERE}: ${key} has ${JSON.stringify(word)}, which is not a lowercase word`);
    return data[key].filter((word) => typeof word === "string");
  };
  const kinds = words("kinds");
  const options = words("options");
  if (new Set(kinds).size !== kinds.length) problems.push(`${WHERE}: "kinds" lists a kind twice`);
  if (new Set(options).size !== options.length) problems.push(`${WHERE}: "options" lists an option twice`);
  if (options.includes("public")) problems.push(`${WHERE}: "public" is not an option: it is on unless --private`);
  if (options.includes("kind")) problems.push(`${WHERE}: "kind" is not an option: it is what --kind sets`);
  const conditions = new Set(["kind", "public", ...options]);
  const needs = (entry, by) => {
    const condition = typeof entry.requires === "string" ? entry.requires.replace(/^!/, "") : entry.requires;
    if (entry.requires !== undefined && !conditions.has(condition)) problems.push(`${WHERE}: ${by} requires ${JSON.stringify(entry.requires)}, which is neither "kind", "public" nor a declared option`);
  };

  if (data.orgSecrets !== undefined) {
    if (!Array.isArray(data.orgSecrets)) problems.push(`${WHERE}: "orgSecrets" must be an array`);
    else {
      const names = [];
      for (const [i, secret] of data.orgSecrets.entries()) {
        const entry = typeof secret === "string" ? { name: secret } : secret;
        if (!isObject(entry) || typeof entry.name !== "string" || !/^[A-Z][A-Z0-9_]*$/.test(entry.name) || Object.keys(entry).some((key) => key !== "name" && key !== "requires")) {
          problems.push(`${WHERE}: orgSecrets[${i}] ${JSON.stringify(secret)} is not a secret name or {name, requires}`);
          continue;
        }
        names.push(entry.name);
        needs(entry, `orgSecrets[${i}]`);
      }
      if (new Set(names).size !== names.length) problems.push(`${WHERE}: "orgSecrets" lists a secret twice`);
    }
  }

  /** The entries of one section that are objects with only known keys; the rest are reported. */
  const section = (key) => {
    if (!Array.isArray(data[key])) {
      problems.push(`${WHERE}: "${key}" must be an array`);
      return [];
    }
    const entries = [];
    for (const [i, entry] of data[key].entries()) {
      if (!isObject(entry)) {
        problems.push(`${WHERE}: ${key}[${i}] must be an object`);
        continue;
      }
      for (const name of Object.keys(entry)) if (!ENTRY_KEYS[key].has(name)) problems.push(`${WHERE}: ${key}[${i}] has "${name}", which is not a key (use ${[...ENTRY_KEYS[key]].join(", ")})`);
      entries.push({ entry, by: `${key}[${i}]` });
    }
    return entries;
  };
  const starters = section("starters");
  const templates = section("templates");
  const todos = section("todos");
  const generated = section("generated");
  const excluded = section("excluded");

  const writes = new Map();
  // Two entries may write one path only if exactly one of them applies: X and !X.
  const opposite = (a, b) => a !== undefined && b !== undefined && (a === `!${b}` || b === `!${a}`);
  const claim = (to, by, requires) => {
    const key = typeof to === "string" ? to.toLowerCase() : to;
    if (!safePath(to)) {
      problems.push(`${WHERE}: ${by} writes to ${JSON.stringify(to)}, which is not a relative path inside the repository (and outside .git)`);
      return;
    }
    // At most two writers, and then exactly X and !X: a third would apply together with one of them.
    const earlier = writes.get(key) ?? [];
    if (earlier.length > 0 && (earlier.length > 1 || !opposite(earlier[0].requires, requires))) problems.push(`${WHERE}: ${by} and ${earlier[0].by} both write ${to}`);
    else writes.set(key, [...earlier, { by, requires }]);
  };
  /** @returns {boolean} whether the source is a readable file inside the repository */
  const source = (from, by) => {
    if (!safePath(from)) {
      problems.push(`${WHERE}: ${by} reads ${JSON.stringify(from)}, which is not a relative path inside the repository`);
      return false;
    }
    if (!isFile(path.join(root, from))) {
      problems.push(`${WHERE}: ${by} reads ${from}, which is not a file that exists`);
      return false;
    }
    return true;
  };

  const covered = new Set();
  for (const { entry: starter, by } of starters) {
    if (typeof starter.from !== "string" || typeof starter.to !== "string") {
      problems.push(`${WHERE}: ${by} needs "from" and "to"`);
      continue;
    }
    needs(starter, by);
    if (starter.todo !== undefined && (typeof starter.todo !== "string" || starter.todo.trim() === "")) problems.push(`${WHERE}: ${by} "todo" must be a non-empty line`);
    claim(starter.to, by, starter.requires);
    if (starter.to.toLowerCase().startsWith(".github/workflows/")) problems.push(`${WHERE}: ${by} writes into .github/workflows/, which is for "templates"`);
    if (starter.perKind !== undefined && typeof starter.perKind !== "boolean") problems.push(`${WHERE}: ${by} "perKind" must be true or false`);
    if (starter.gate !== undefined && starter.gate !== true) problems.push(`${WHERE}: ${by} "gate" must be true, or left out`);
    if (starter.gate === true && !starter.to.endsWith(".md")) problems.push(`${WHERE}: ${by} is gated, which only works on a Markdown file: the scan reads brace placeholders outside code`);
    let sources = [starter.from];
    if (starter.perKind === true) {
      if (!starter.from.includes("KIND")) problems.push(`${WHERE}: ${by} is perKind but "from" has no KIND`);
      if (starter.requires !== "kind") problems.push(`${WHERE}: ${by} is perKind, so it must require "kind"`);
      if (kinds.length === 0) problems.push(`${WHERE}: ${by} is perKind but "kinds" is empty`);
      sources = kinds.map((kind) => starter.from.replaceAll("KIND", kind));
    }
    let substitute = [];
    if (starter.substitute !== undefined) {
      if (Array.isArray(starter.substitute) && starter.substitute.every((word) => typeof word === "string" && word !== "")) substitute = starter.substitute;
      else problems.push(`${WHERE}: ${by} "substitute" must be an array of non-empty words`);
    }
    let replace = {};
    if (starter.replace !== undefined) {
      if (isObject(starter.replace) && Object.keys(starter.replace).every((text) => text !== "") && Object.values(starter.replace).every((value) => typeof value === "string")) {
        replace = starter.replace;
        for (const value of Object.values(replace)) for (const token of unknownTokens(value)) problems.push(`${WHERE}: ${by} uses {${token}} in a replace value, which is not one of ${[...TOKENS].map((t) => `{${t}}`).join(", ")}`);
      } else problems.push(`${WHERE}: ${by} "replace" must map non-empty texts to strings`);
    }
    for (const from of sources) {
      covered.add(from);
      if (!source(from, by)) continue;
      const text = await readFile(path.join(root, from), "utf8");
      for (const word of substitute) if (!text.includes(word)) problems.push(`${WHERE}: ${by} replaces "${word}", which ${from} does not contain`);
      for (const literal of Object.keys(replace)) if (!text.includes(literal)) problems.push(`${WHERE}: ${by} replaces ${JSON.stringify(literal)}, which ${from} does not contain`);
    }
  }

  const named = new Set();
  for (const { entry: template, by } of templates) {
    if (typeof template.name !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(template.name)) {
      problems.push(`${WHERE}: ${by} needs a "name" that is a template's file name without .yml`);
      continue;
    }
    needs(template, by);
    if (template.todo !== undefined && (typeof template.todo !== "string" || template.todo.trim() === "")) problems.push(`${WHERE}: ${by} "todo" must be a non-empty line`);
    if (named.has(template.name)) problems.push(`${WHERE}: the template "${template.name}" is listed twice`);
    named.add(template.name);
    claim(`.github/workflows/${template.name}.yml`, by, template.requires);
    if (!isFile(path.join(root, "workflow-templates", `${template.name}.yml`))) problems.push(`${WHERE}: ${by} names "${template.name}", which is not in workflow-templates/`);
    if (!Object.hasOwn(syncTemplates, template.name)) problems.push(`${WHERE}: ${by} names "${template.name}", which blueprint/sync.json does not list`);
    covered.add(`workflow-templates/${template.name}.yml`);
  }

  for (const { entry, by } of todos) {
    if (typeof entry.text !== "string" || entry.text.trim() === "") problems.push(`${WHERE}: ${by} needs "text"`);
    else for (const token of unknownTokens(entry.text)) problems.push(`${WHERE}: ${by} uses {${token}}, which is not one of ${[...TOKENS].map((t) => `{${t}}`).join(", ")}`);
    needs(entry, by);
  }

  for (const { entry, by } of generated) {
    if (typeof entry.what !== "string" || entry.what.trim() === "") problems.push(`${WHERE}: ${by} needs "what"`);
    claim(entry.to, by);
  }

  for (const { entry, by } of excluded) {
    if (typeof entry.reason !== "string" || entry.reason.trim() === "") problems.push(`${WHERE}: ${by} needs a "reason"`);
    if (typeof entry.from === "string" && source(entry.from, by)) covered.add(entry.from);
    else if (typeof entry.from !== "string") problems.push(`${WHERE}: ${by} needs "from"`);
  }

  const everything = [
    ...(await filesUnder(path.join(root, "blueprint/files"))).map((name) => `blueprint/files/${name}`),
    ...(await readdir(path.join(root, "workflow-templates"))).filter((name) => name.endsWith(".yml")).sort().map((name) => `workflow-templates/${name}`),
  ];
  for (const from of everything) {
    if (!covered.has(from)) problems.push(`${WHERE}: ${from} is neither a starter, a template nor excluded with a reason`);
  }
  return problems;
}
