// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { embed, embeddedCommand, problems } from "../bin/managed-hook.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = fs.readFileSync(path.join(root, "blueprint/claude/hooks/guard-git-options.mjs"), "utf8");
const settingsText = fs.readFileSync(path.join(root, "blueprint/claude/managed-settings.json"), "utf8");

describe("managed hook embedding", () => {
  it("has the committed source embedded in managed-settings.json", async () => {
    assert.deepEqual(await problems(root), []);
  });

  it("embeds as one shell-safe command, with no quote, backtick or dollar from the source in it", () => {
    const command = embeddedCommand(source);
    assert.match(command, /^node --input-type=module -e "import\('data:text\/javascript;base64,[A-Za-z0-9+/=]+'\)"$/);
  });

  it("stays far below the 128 KiB that one argument may hold on Linux, since the command reaches sh -c as one", () => {
    // The kernel caps a single argument at 32 pages (131072 bytes). Anthropic documents no limit of its own.
    // 80 KB of source encodes to about 107 KB, which leaves room for the wrapper and a margin.
    const limit = 80_000;
    const bytes = Buffer.byteLength(source, "utf8");
    assert.ok(bytes <= limit, `the hook source is ${bytes} bytes, over ${limit}: ship it as a plugin (blueprint/README.md, hooks.PreToolUse) or cut it down`);
    const command = embeddedCommand(source);
    assert.ok(command.length <= 110_000, `the embedded command is ${command.length} characters`);
    assert.ok(command.length < 131_072);
  });

  it("is idempotent, and keeps every other key of the settings as it was", () => {
    const once = embed(settingsText, source);
    assert.equal(embed(once, source), once);
    const before = JSON.parse(settingsText);
    const after = JSON.parse(once);
    delete before.hooks;
    delete after.hooks;
    assert.deepEqual(after, before);
  });

  it("places the block before companyAnnouncements when there is none", () => {
    const bare = settingsText.replace(/\n {2}"hooks": \{\n[\s\S]*?\n {2}\},\n/, "\n");
    assert.ok(!("hooks" in JSON.parse(bare)));
    const placed = embed(bare, source);
    assert.equal(placed, settingsText);
  });

  it("reports a source that differs from the embedded copy, and the cli exits 1", () => {
    const edited = `${source}\n// changed\n`;
    assert.notEqual(embed(settingsText, edited), settingsText);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "managed-hook-"));
    try {
      fs.mkdirSync(path.join(dir, "blueprint/claude/hooks"), { recursive: true });
      fs.mkdirSync(path.join(dir, "bin"));
      fs.copyFileSync(path.join(root, "bin/managed-hook.mjs"), path.join(dir, "bin/managed-hook.mjs"));
      fs.writeFileSync(path.join(dir, "blueprint/claude/managed-settings.json"), settingsText);
      fs.writeFileSync(path.join(dir, "blueprint/claude/hooks/guard-git-options.mjs"), edited);
      const run = (flag) => spawnSync(process.execPath, [path.join(dir, "bin/managed-hook.mjs"), flag], { encoding: "utf8" });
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
