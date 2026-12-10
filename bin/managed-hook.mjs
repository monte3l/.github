// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

/**
 * Embeds the managed hooks in the managed settings, and checks that the
 * embedded copies are the sources.
 *
 * Server managed settings are JSON and cannot deliver a script file, so each
 * hook in `blueprint/claude/hooks/` ships as one inline command:
 * `node --input-type=module -e "import('data:text/javascript;base64,...')"`.
 * A data URL keeps the source out of every shell quoting rule (it holds quotes,
 * backticks and `$`), and needs nothing but node. A hook with a `library` (the
 * repository-scope hook uses guard-git-options' shell parser) gets that file as
 * a second data URL, imported first under `globalThis.monte3lLibrary`, so the
 * library is encoded once and does not run as a hook of its own.
 *
 *   node bin/managed-hook.mjs --write   regenerate the `hooks` block of managed-settings.json
 *   node bin/managed-hook.mjs --check   exit 1 when the block differs from the sources
 *
 * `--check` is also the docs kit's parity module (listed in `docs.config.mjs`
 * `parity`), so a source edit that is not embedded cannot merge.
 */
import { realpathSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const GIT_OPTIONS = "blueprint/claude/hooks/guard-git-options.mjs";
const REPO_SCOPE = "blueprint/claude/hooks/guard-repo-scope.mjs";
const SETTINGS = "blueprint/claude/managed-settings.json";
const START = '\n  "hooks": {\n';
const END = "\n  },\n";

/**
 * The managed PreToolUse hooks, in order. `onFailure: "block"` makes a hook that cannot start block the
 * call (guard-git-options fails closed); the repository-scope hook fails open, so it leaves it out. The
 * device tools of a folder-access thread share the repository-scope entry, so its 70 KB command is in the
 * file once; that part of the matcher is untested (M3LI-13, V7).
 */
export const DEVICE_TOOLS = ["mcp__remote-devices__device_bash", "mcp__remote-devices__device_commit_files"];
export const HOOKS = [
  { matcher: "Bash", source: GIT_OPTIONS, onFailure: "block" },
  { matcher: ["Bash", "Write", "Edit", "NotebookEdit", ...DEVICE_TOOLS].join("|"), source: REPO_SCOPE, library: GIT_OPTIONS },
];

/** Every file the hooks are built from. */
export const SOURCES = [...new Set(HOOKS.flatMap((h) => (h.library ? [h.library, h.source] : [h.source])))];

/** A data URL module of `source`. A leading shebang line is dropped: it is not part of a data URL module. */
function dataUrl(source) {
  const code = source.replace(/^#!.*\n/, "");
  return `data:text/javascript;base64,${Buffer.from(code, "utf8").toString("base64")}`;
}

/** The inline command that runs `source`, with `library` imported first when it has one. */
export function embeddedCommand(source, library) {
  if (library === undefined) return `node --input-type=module -e "import('${dataUrl(source)}')"`;
  return `node --input-type=module -e "globalThis.monte3lLibrary={};globalThis.monte3lLibrary.gitOptions=await import('${dataUrl(library)}');await import('${dataUrl(source)}')"`;
}

/** The text of the top-level `hooks` block for `sources` (path to text), written the way the rest of the file is. */
export function hooksBlock(sources) {
  const PreToolUse = HOOKS.map((h) => {
    const command = embeddedCommand(sources[h.source], h.library === undefined ? undefined : sources[h.library]);
    const entry = { type: "command", command, timeout: 30, ...(h.onFailure ? { onFailure: h.onFailure } : {}) };
    return { matcher: h.matcher, hooks: [entry] };
  });
  const inner = JSON.stringify({ PreToolUse }, null, 2).split("\n").map((line) => `  ${line}`);
  return `${START}${inner.slice(1, -1).join("\n")}${END}`;
}

/** Where the `hooks` block sits in the settings text: [start, end), or null when there is none. */
function findBlock(text) {
  const start = text.indexOf(START);
  if (start < 0) return null;
  const end = text.indexOf(END, start + START.length);
  return end < 0 ? null : [start, end + END.length];
}

/** The settings text with the block for `sources` (path to text) in it. */
export function embed(settingsText, sources) {
  const block = hooksBlock(sources);
  const found = findBlock(settingsText);
  if (found) return settingsText.slice(0, found[0]) + block + settingsText.slice(found[1]);
  const anchor = '\n  "companyAnnouncements"';
  const at = settingsText.indexOf(anchor);
  if (at < 0) throw new Error(`${SETTINGS}: no "companyAnnouncements" key to place the hooks block before`);
  return settingsText.slice(0, at) + block + settingsText.slice(at + 1);
}

/** The text of every source file under `root`. */
export async function readSources(root) {
  const entries = await Promise.all(SOURCES.map(async (file) => [file, await readFile(path.join(root, file), "utf8")]));
  return Object.fromEntries(entries);
}

/** Problems with the embedded copies, as the docs kit's parity modules return them. */
export async function problems(root) {
  const sources = await readSources(root);
  const text = await readFile(path.join(root, SETTINGS), "utf8");
  try {
    JSON.parse(text);
  } catch (error) {
    return [`${SETTINGS}: not valid JSON (${error.message})`];
  }
  if (embed(text, sources) !== text) {
    return [`${SETTINGS}: the hooks block is not the current ${SOURCES.join(", ")}; run \`node bin/managed-hook.mjs --write\``];
  }
  return [];
}

export default async function parity({ root }) {
  return problems(root);
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const mode = process.argv[2];
  if (mode === "--check") {
    const found = await problems(root);
    for (const line of found) console.error(line);
    process.exitCode = found.length > 0 ? 1 : 0;
  } else if (mode === "--write") {
    const file = path.join(root, SETTINGS);
    const next = embed(await readFile(file, "utf8"), await readSources(root));
    JSON.parse(next);
    await writeFile(file, next);
    console.log(`${SETTINGS}: hooks block written`);
  } else {
    console.error("usage: node bin/managed-hook.mjs --check | --write");
    process.exitCode = 2;
  }
}

// Compare real paths: node reports the module's real path, and a symlinked directory (macOS /var) would never match.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) await main();
