// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

/**
 * Parity for the hand-pinned tool versions in `blueprint/pins.json`, run by
 * `bin/check.mjs` (listed in its `PARITY`). Dependabot does
 * not read these values, so `pins.json` is the one record. It fails when a
 * listed file does not carry the pinned version, or carries another version
 * next to it, so a bump that misses one copy cannot merge. A pin of a
 * downloaded archive also has its `sha256`, checked the same way: a new version
 * with the old digest would fail every run.
 *
 * Offline on purpose: whether a pin is stale is `bin/pin-freshness.sh`'s job.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * @param {{name: string, version: string, pattern: string, sha256?: string, sha256Pattern?: string, files: string[]}} pin
 * @param {string} file path shown in messages
 * @param {string} text the file's content
 * @returns {string[]}
 */
export function pinProblems(pin, file, text) {
  const problems = valueProblems(pin.name, pin.pattern, "{version}", pin.version, file, text);
  if (pin.sha256 === undefined && pin.sha256Pattern === undefined) return problems;
  if (!/^[0-9a-f]{64}$/.test(pin.sha256 ?? "") || pin.sha256Pattern === undefined) {
    return [...problems, `blueprint/pins.json: ${pin.name} needs both a 64-character sha256 and a sha256Pattern`];
  }
  return [...problems, ...valueProblems(`${pin.name} sha256`, pin.sha256Pattern, "{sha256}", pin.sha256, file, text)];
}

/** Every value `pattern` finds in `text` must be `wanted`, and there must be one. */
function valueProblems(name, pattern, token, wanted, file, text) {
  if (!pattern.includes(token)) return [`blueprint/pins.json: ${name} pattern has no ${token}`];
  const [before, after] = pattern.split(token).map(escape);
  const found = [...text.matchAll(new RegExp(`${before}([^"\\s]+)${after}`, "g"))].map((m) => m[1]);
  if (found.length === 0) return [`${file}: no ${name} pin matches \`${pattern}\``];
  return found.filter((v) => v !== wanted).map((v) => `${file}: ${name} pins ${v}, blueprint/pins.json says ${wanted}`);
}

export default async function parity({ root }) {
  const pins = JSON.parse(await readFile(path.join(root, "blueprint/pins.json"), "utf8"));
  const problems = [];
  for (const pin of pins) {
    for (const file of pin.files) {
      let text;
      try {
        text = await readFile(path.join(root, file), "utf8");
      } catch {
        problems.push(`blueprint/pins.json: ${pin.name} lists ${file}, which does not exist`);
        continue;
      }
      problems.push(...pinProblems(pin, file, text));
    }
  }
  return problems;
}
