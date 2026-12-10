// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { HOOKS, SOURCES, embed, embeddedCommand, problems } from "../bin/managed-hook.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sources = Object.fromEntries(SOURCES.map((file) => [file, fs.readFileSync(path.join(root, file), "utf8")]));
const settingsText = fs.readFileSync(path.join(root, "blueprint/claude/managed-settings.json"), "utf8");
const commands = HOOKS.map((h) => embeddedCommand(sources[h.source], h.library === undefined ? undefined : sources[h.library]));

describe("managed hook embedding", () => {
  it("has the committed sources embedded in managed-settings.json", async () => {
    assert.deepEqual(await problems(root), []);
  });

  it("embeds each hook as one shell-safe command, with no quote, backtick or dollar from a source in it", () => {
    const url = "'data:text/javascript;base64,[A-Za-z0-9+/=]+'";
    for (const command of commands) {
      assert.match(
        command,
        new RegExp(`^node --input-type=module -e "(?:import\\(${url}\\)|globalThis\\.monte3lLibrary=\\{\\};globalThis\\.monte3lLibrary\\.gitOptions=await import\\(${url}\\);await import\\(${url}\\))"$`),
      );
    }
  });

  it("writes one PreToolUse entry per hook, in order, and only the fail-closed one blocks on failure", () => {
    const entries = JSON.parse(settingsText).hooks.PreToolUse;
    assert.deepEqual(entries.map((e) => e.matcher), HOOKS.map((h) => h.matcher));
    assert.deepEqual(entries.map((e) => e.hooks[0].onFailure), HOOKS.map((h) => h.onFailure));
    assert.deepEqual(entries.map((e) => e.hooks[0].command), commands);
  });

  it("stays far below the 128 KiB that one argument may hold on Linux, since each command reaches sh -c as one", () => {
    // The kernel caps a single argument at 32 pages (131072 bytes). Anthropic documents no limit of its own.
    // A command is about 4/3 of the sources it embeds (base64); 80 KB of source leaves room for the wrapper.
    for (const h of HOOKS) {
      const files = h.library === undefined ? [h.source] : [h.library, h.source];
      const bytes = files.reduce((n, f) => n + Buffer.byteLength(sources[f], "utf8"), 0);
      assert.ok(bytes <= 80_000, `${files.join(" + ")} is ${bytes} bytes, over 80000: ship the hooks as a plugin (blueprint/README.md, hooks.PreToolUse) or cut them down`);
    }
    for (const command of commands) {
      assert.ok(command.length <= 110_000, `an embedded command is ${command.length} characters`);
      assert.ok(command.length < 131_072);
    }
  });

  it("is idempotent, and keeps every other key of the settings as it was", () => {
    const once = embed(settingsText, sources);
    assert.equal(embed(once, sources), once);
    const before = JSON.parse(settingsText);
    const after = JSON.parse(once);
    delete before.hooks;
    delete after.hooks;
    assert.deepEqual(after, before);
  });

  it("places the block before companyAnnouncements when there is none", () => {
    const bare = settingsText.replace(/\n {2}"hooks": \{\n[\s\S]*?\n {2}\},\n/, "\n");
    assert.ok(!("hooks" in JSON.parse(bare)));
    const placed = embed(bare, sources);
    assert.equal(placed, settingsText);
  });

  it("reports any source that differs from its embedded copy, and the cli exits 1", () => {
    for (const changed of SOURCES) {
      const edited = { ...sources, [changed]: `${sources[changed]}\n// changed\n` };
      assert.notEqual(embed(settingsText, edited), settingsText, changed);
    }

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "managed-hook-"));
    try {
      fs.mkdirSync(path.join(dir, "blueprint/claude/hooks"), { recursive: true });
      fs.mkdirSync(path.join(dir, "bin"));
      fs.copyFileSync(path.join(root, "bin/managed-hook.mjs"), path.join(dir, "bin/managed-hook.mjs"));
      fs.writeFileSync(path.join(dir, "blueprint/claude/managed-settings.json"), settingsText);
      for (const file of SOURCES) fs.writeFileSync(path.join(dir, file), sources[file]);
      const run = (flag) => spawnSync(process.execPath, [path.join(dir, "bin/managed-hook.mjs"), flag], { encoding: "utf8" });
      assert.equal(run("--check").status, 0);
      fs.appendFileSync(path.join(dir, SOURCES.at(-1)), "\n// changed\n");
      const stale = run("--check");
      assert.equal(stale.status, 1);
      assert.match(stale.stderr, /managed-hook\.mjs --write/);
      assert.equal(run("--write").status, 0);
      assert.equal(run("--check").status, 0);
      assert.equal(run("--bogus").status, 2);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
