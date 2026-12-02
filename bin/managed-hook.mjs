// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

/**
 * Embeds the managed git-options hook in the managed settings, and checks that
 * the embedded copy is the source.
 *
 * Server managed settings are JSON and cannot deliver a script file, so the
 * hook in `blueprint/claude/hooks/guard-git-options.mjs` ships as one inline
 * command: `node --input-type=module -e "import('data:text/javascript;base64,...')"`.
 * A data URL keeps the source out of every shell quoting rule (it holds quotes,
 * backticks and `$`), and needs nothing but node.
 *
 *   node bin/managed-hook.mjs --write   regenerate the `hooks` block of managed-settings.json
 *   node bin/managed-hook.mjs --check   exit 1 when the block differs from the source
 *
 * `--check` is also the docs kit's parity module (listed in `docs.config.mjs`
 * `parity`), so a source edit that is not embedded cannot merge.
 */
import { realpathSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const SOURCE = "blueprint/claude/hooks/guard-git-options.mjs";
const SETTINGS = "blueprint/claude/managed-settings.json";
const START = '\n  "hooks": {\n';
const END = "\n  },\n";

/** The inline command that runs `source`. A leading shebang line is dropped: it is not part of a data URL module. */
export function embeddedCommand(source) {
  const code = source.replace(/^#!.*\n/, "");
  const encoded = Buffer.from(code, "utf8").toString("base64");
  return `node --input-type=module -e "import('data:text/javascript;base64,${encoded}')"`;
}

/** The text of the top-level `hooks` block, written the way the rest of the file is (two-space indent). */
export function hooksBlock(command) {
  const entry = { type: "command", command, timeout: 30, onFailure: "block" };
  const hooks = { PreToolUse: [{ matcher: "Bash", hooks: [entry] }] };
  const inner = JSON.stringify(hooks, null, 2).split("\n").map((line) => `  ${line}`);
  return `${START}${inner.slice(1, -1).join("\n")}${END}`;
}

/** Where the `hooks` block sits in the settings text: [start, end), or null when there is none. */
function findBlock(text) {
  const start = text.indexOf(START);
  if (start < 0) return null;
  const end = text.indexOf(END, start + START.length);
  return end < 0 ? null : [start, end + END.length];
}

/** The settings text with the block for `source` in it. */
export function embed(settingsText, source) {
  const block = hooksBlock(embeddedCommand(source));
  const found = findBlock(settingsText);
  if (found) return settingsText.slice(0, found[0]) + block + settingsText.slice(found[1]);
  const anchor = '\n  "companyAnnouncements"';
  const at = settingsText.indexOf(anchor);
  if (at < 0) throw new Error(`${SETTINGS}: no "companyAnnouncements" key to place the hooks block before`);
  return settingsText.slice(0, at) + block + settingsText.slice(at + 1);
}

/** Problems with the embedded copy, as the docs kit's parity modules return them. */
export async function problems(root) {
  const source = await readFile(path.join(root, SOURCE), "utf8");
  const text = await readFile(path.join(root, SETTINGS), "utf8");
  try {
    JSON.parse(text);
  } catch (error) {
    return [`${SETTINGS}: not valid JSON (${error.message})`];
  }
  if (embed(text, source) !== text) {
    return [`${SETTINGS}: the hooks block is not the current ${SOURCE}; run \`node bin/managed-hook.mjs --write\``];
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
    const next = embed(await readFile(file, "utf8"), await readFile(path.join(root, SOURCE), "utf8"));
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
