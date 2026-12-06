import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

// The entries the settings starter (what a new repository gets as .claude/settings.json) has for a hook script.
// Wiring used to be a todo for a person; it ships wired now, so this is where it is held to the live settings.
const starterWiring = (script) =>
  JSON.parse(read("blueprint/files/claude-settings.json")).hooks.PreToolUse.flatMap((g) => g.hooks.map((h) => ({ matcher: g.matcher, ...h }))).filter((h) => h.command.includes(script));
const liveWiring = (script) =>
  JSON.parse(read(".claude/settings.json")).hooks.PreToolUse.flatMap((g) => g.hooks.map((h) => ({ matcher: g.matcher, ...h }))).filter((h) => h.command.includes(script));

describe("worktree guard starter", () => {
  it("is byte-identical to the hook that runs in this repository", () => {
    // The template sync compares a repository's copy with the starter, so a starter that
    // drifted from the live hook would hand out a different guard than the one tested here.
    assert.equal(read("blueprint/files/guard-shared-checkout.mjs"), read(".claude/hooks/guard-shared-checkout.mjs"));
  });

  it("is written where bootstrap.json and sync.json say, and the hook is wired in settings.json", () => {
    const bootstrap = JSON.parse(read("blueprint/bootstrap.json"));
    const entry = bootstrap.starters.find((s) => s.from === "blueprint/files/guard-shared-checkout.mjs");
    assert.equal(entry?.to, ".claude/hooks/guard-shared-checkout.mjs");
    assert.equal(entry.todo, undefined, "no todo: the settings starter wires it");
    const shipped = starterWiring("guard-shared-checkout.mjs");
    assert.deepEqual(shipped.map((h) => h.matcher).sort(), ["Bash", "Write|Edit|NotebookEdit"], "a new repository gets both entries");
    assert.ok(shipped.every((h) => h.onFailure === "block"));
    assert.deepEqual(shipped.map((h) => h.command), liveWiring("guard-shared-checkout.mjs").map((h) => h.command), "with the command that runs here");

    const sync = JSON.parse(read("blueprint/sync.json"));
    const starter = sync.starters["guard-shared-checkout.mjs"];
    assert.equal(starter.mode, "managed");
    assert.equal(starter.paths[0], entry.to, "the first sync path is where bootstrap writes it");

    const settings = JSON.parse(read(".claude/settings.json"));
    const wired = settings.hooks.PreToolUse.flatMap((g) => g.hooks.map((h) => ({ matcher: g.matcher, ...h })))
      .filter((h) => h.command.includes("guard-shared-checkout.mjs"));
    assert.deepEqual(wired.map((h) => h.matcher).sort(), ["Bash", "Write|Edit|NotebookEdit"]);
    assert.ok(wired.every((h) => h.onFailure === "block"));
  });

  it("documents both settings entries the todo points at", () => {
    const readme = read("blueprint/README.md");
    assert.match(readme, /### Worktree guard/);
    assert.equal((readme.match(/guard-shared-checkout\.mjs\\"",\n  "timeout": 30,\n  "onFailure": "block"/g) ?? []).length, 2);
  });
});

describe("sign-off guard starter", () => {
  it("is byte-identical to the hook that runs in this repository", () => {
    assert.equal(read("blueprint/files/require-signoff.sh"), read(".claude/hooks/require-signoff.sh"));
  });

  it("is written where bootstrap.json and sync.json say, and the hook is wired in settings.json", () => {
    const bootstrap = JSON.parse(read("blueprint/bootstrap.json"));
    const entry = bootstrap.starters.find((s) => s.from === "blueprint/files/require-signoff.sh");
    assert.equal(entry?.to, ".claude/hooks/require-signoff.sh");
    assert.equal(entry.todo, undefined, "no todo: the settings starter wires it");
    const shipped = starterWiring("require-signoff.sh");
    assert.deepEqual(shipped.map((h) => h.matcher), ["Bash"]);
    assert.equal(shipped[0].onFailure, "block");
    assert.deepEqual(shipped.map((h) => h.command), liveWiring("require-signoff.sh").map((h) => h.command), "with the command that runs here");

    const sync = JSON.parse(read("blueprint/sync.json"));
    const starter = sync.starters["require-signoff.sh"];
    assert.equal(starter.mode, "managed");
    assert.equal(starter.paths[0], entry.to, "the first sync path is where bootstrap writes it");

    const settings = JSON.parse(read(".claude/settings.json"));
    const wired = settings.hooks.PreToolUse.flatMap((g) => g.hooks.map((h) => ({ matcher: g.matcher, ...h })))
      .filter((h) => h.command.includes("require-signoff.sh"));
    assert.deepEqual(wired.map((h) => h.matcher), ["Bash"]);
    assert.equal(wired[0].onFailure, "block");
  });

  it("documents the settings entry the todo points at, run through bash so it needs no executable bit", () => {
    const readme = read("blueprint/README.md");
    assert.match(readme, /### Sign-off guard/);
    assert.match(readme, /"command": "bash \\"\$CLAUDE_PROJECT_DIR\/\.claude\/hooks\/require-signoff\.sh\\"",\n  "timeout": 30,\n  "onFailure": "block"/);
  });

  it("is wired here with the command the README shows, and that command runs and blocks", async () => {
    const { spawnSync } = await import("node:child_process");
    const settings = JSON.parse(read(".claude/settings.json"));
    const wired = settings.hooks.PreToolUse.flatMap((g) => g.hooks).find((h) => h.command.includes("require-signoff.sh"));
    const example = /"command": (".*require-signoff\.sh\\""),/.exec(read("blueprint/README.md"));
    assert.equal(wired.command, JSON.parse(example[1]), "settings.json and the README example differ");
    // Run it as Claude Code does: through a shell, with the project directory in the environment.
    const run = (command) =>
      spawnSync("sh", ["-c", wired.command], {
        input: JSON.stringify({ tool_name: "Bash", tool_input: { command } }),
        encoding: "utf8",
        env: { ...process.env, CLAUDE_PROJECT_DIR: root },
      });
    assert.equal(run("git commit -m x").status, 2);
    assert.equal(run("git commit -s -m x").status, 0);
  });
});

// Each starter is the live copy that runs in this repository: [starter, live path, matcher or null when it is not a hook].
const GUARDS = [
  ["guard-secret-writes.mjs", ".claude/hooks/guard-secret-writes.mjs", "Write|Edit|NotebookEdit"],
  ["guard-double-background.mjs", ".claude/hooks/guard-double-background.mjs", "Bash"],
  ["guard-git-push-signed.mjs", ".claude/hooks/guard-git-push-signed.mjs", "Bash"],
  ["guard-shell-portability.mjs", ".claude/hooks/guard-shell-portability.mjs", "Bash"],
  ["signed-range.mjs", "bin/lib/signed-range.mjs", null],
];

describe("guard starters", () => {
  for (const [name, live, matcher] of GUARDS) {
    it(`${name} is identical to the copy that runs here, and bootstrap.json and sync.json write it to the same path`, () => {
      assert.equal(read(`blueprint/files/${name}`), read(live));
      const entry = JSON.parse(read("blueprint/bootstrap.json")).starters.find((s) => s.from === `blueprint/files/${name}`);
      assert.equal(entry?.to, live);
      const starter = JSON.parse(read("blueprint/sync.json")).starters[name];
      assert.equal(starter?.mode, "managed");
      assert.equal(starter.paths[0], live, "the first sync path is where bootstrap writes it");
      if (matcher !== null) {
        assert.equal(entry.todo, undefined, "no todo: the settings starter wires it");
        const shipped = starterWiring(name);
        assert.ok(shipped.some((h) => h.matcher === matcher), `a new repository gets it under ${matcher}`);
        assert.ok(shipped.every((h) => h.onFailure === "block"));
        assert.deepEqual(shipped.map((h) => h.command), liveWiring(name).map((h) => h.command), "with the command that runs here");
      }
    });

    if (matcher === null) continue;
    it(`${name} is wired in settings.json under ${matcher} and the README documents the entry`, () => {
      const settings = JSON.parse(read(".claude/settings.json"));
      const wired = settings.hooks.PreToolUse.filter((g) => g.matcher === matcher).flatMap((g) => g.hooks).filter((h) => h.command.includes(name));
      assert.equal(wired.length, 1);
      assert.equal(wired[0].onFailure, "block");
      assert.match(read("blueprint/README.md"), /### Other guards/);
    });
  }
});

describe("working-tracker-items skill starter", () => {
  const live = ".claude/skills/working-tracker-items/SKILL.md";
  it("is identical to the skill that runs here, and bootstrap.json and sync.json write it to the same path", () => {
    // Every org repository gets this copy through the template sync, so a starter that
    // drifted from the live skill would hand out a different close-out rule than the one used here.
    assert.equal(read("blueprint/files/working-tracker-items.md"), read(live));
    const entry = JSON.parse(read("blueprint/bootstrap.json")).starters.find((s) => s.from === "blueprint/files/working-tracker-items.md");
    assert.equal(entry?.to, live);
    const starter = JSON.parse(read("blueprint/sync.json")).starters["working-tracker-items.md"];
    assert.equal(starter?.mode, "managed");
    assert.equal(starter.paths[0], live, "the first sync path is where bootstrap writes it");
  });

  it("names itself as its folder does, and keeps tracker detail out of public text", () => {
    const skill = read(live);
    assert.match(skill, /^---\nname: working-tracker-items\n/);
    assert.match(skill, /Nothing private crosses into public text/);
  });
});
