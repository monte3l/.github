import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const settings = JSON.parse(fs.readFileSync(path.join(root, "blueprint/claude/managed-settings.json"), "utf8"));
const { deny, ask } = settings.permissions;

// The documented Bash rule syntax (code.claude.com/docs/en/permissions): `*`
// matches any text, and a trailing ` *` also matches the bare command. This is
// a model of that text, not of Claude Code itself.
function bashRule(rule) {
  const m = /^Bash\((.*)\)$/.exec(rule);
  if (!m) return null;
  let body = m[1];
  const trailing = body.endsWith(" *");
  if (trailing) body = body.slice(0, -2);
  const re = body
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${re}${trailing ? "( .*)?" : ""}$`);
}

function matches(rules, command) {
  return rules.map(bashRule).filter(Boolean).some((re) => re.test(command));
}

describe("managed settings: force-push rules", () => {
  it("denies a plain force push in every position", () => {
    for (const cmd of [
      "git push --force",
      "git push --force origin main",
      "git push origin feature --force",
      "git push origin feature --force --tags",
      "git push -f",
      "git push -f origin feature",
      "git push origin feature -f",
    ]) {
      assert.ok(matches(deny, cmd), `deny should match: ${cmd}`);
    }
  });

  it("does not deny --force-with-lease, so the ask rule can fire", () => {
    for (const cmd of [
      "git push --force-with-lease",
      "git push --force-with-lease origin feature",
      "git push origin feature --force-with-lease",
      "git push --force-with-lease=feature:abc123 origin feature",
    ]) {
      assert.ok(!matches(deny, cmd), `deny must not match: ${cmd}`);
      assert.ok(matches(ask, cmd), `ask should match: ${cmd}`);
    }
  });

  it("still denies --force-with-lease combined with a bare --force", () => {
    assert.ok(matches(deny, "git push --force-with-lease --force origin feature"));
  });

  it("leaves no ask rule that a deny rule shadows", () => {
    for (const rule of ask) {
      if (!rule.startsWith("Bash(")) continue;
      // The rule text with every `*` replaced by a word is a command it must match.
      const sample = rule.slice("Bash(".length, -1).replace(/ \*$/, "").replace(/\*/g, "x");
      if (matches(deny, sample)) {
        assert.fail(`ask rule can never fire, a deny rule matches its sample command: ${rule} (${sample})`);
      }
    }
  });
});

// Sandbox paths are not permission-rule paths: `~/` and `/` are literal prefixes and a
// bare `**/x` is not documented, so a Read rule maps to `~/**/x`, and `~/dir/**` to `~/dir`.
function sandboxPath(readRule) {
  const m = /^Read\((.*)\)$/.exec(readRule);
  if (!m) return null;
  const p = m[1];
  if (p.startsWith("**/")) return `~/${p}`;
  if (p.startsWith("~/") && p.endsWith("/**")) return p.slice(0, -3);
  return p;
}

function versionAtLeast(actual, minimum) {
  const a = actual.split(".").map(Number);
  const b = minimum.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return true;
}

describe("managed settings: sandbox", () => {
  const { sandbox } = settings;

  it("is on, fails closed, and does not auto-allow Bash (soft stage)", () => {
    assert.equal(sandbox.enabled, true);
    assert.equal(sandbox.failIfUnavailable, true);
    assert.equal(sandbox.autoAllowBashIfSandboxed, false);
    // Stage 2 sets this to false (strict, admin-required) and flips this assertion on purpose.
    assert.notEqual(sandbox.allowUnsandboxedCommands, false);
  });

  it("requires a client that understands the admin-required rules (2.1.285)", () => {
    assert.ok(versionAtLeast(settings.requiredMinimumVersion, "2.1.285"), settings.requiredMinimumVersion);
  });

  it("mirrors every Read deny as a sandbox denyRead, so the two lists cannot drift", () => {
    const denyRead = sandbox.filesystem.denyRead;
    for (const rule of deny) {
      const p = sandboxPath(rule);
      if (p) assert.ok(denyRead.includes(p), `denyRead should list ${p} (from ${rule})`);
    }
    // The reverse: a denyRead path whose Read deny was removed is a leftover.
    const mapped = new Set(deny.map(sandboxPath).filter(Boolean));
    for (const p of denyRead) assert.ok(mapped.has(p), `denyRead lists ${p} with no matching Read deny`);
  });

  it("excludes exactly the documented commands, so the hole cannot widen quietly", () => {
    assert.deepEqual(sandbox.excludedCommands, [
      "git push *", "git fetch *", "git pull *", "git commit *",
      "git add *", "git checkout *", "git switch *", "git merge *", "git rebase *", "git reset *",
      "git restore *", "git stash *", "git branch *", "git tag *", "git rm *", "git mv *",
      "git cherry-pick *", "git revert *",
      "gh *", "docker *",
    ]);
  });

  it("never excludes git config: an unsandboxed one would write .git/config past denyWrite", () => {
    assert.ok(!sandbox.excludedCommands.some((c) => /^git (config|remote|submodule|clone|init)\b/.test(c)));
  });

  it("asks before any retry outside the sandbox, so the escape is a human decision in auto mode", () => {
    assert.ok(settings.permissions.ask.includes("Bash(dangerouslyDisableSandbox:true)"));
    assert.ok(!settings.permissions.allow.includes("Bash(dangerouslyDisableSandbox:true)"));
  });

  it("keeps the unsandboxed git commands from running a helper the caller names", () => {
    for (const cmd of [
      "git fetch --upload-pack=evil origin",
      "git fetch origin --upload-pack evil",
      "git pull --upload-pack=evil",
      "git push --receive-pack=evil origin main",
      "git push origin main --exec=evil",
      // git accepts any unambiguous prefix of a long option
      "git fetch --upl=evil origin",
      "git fetch --uploa evil",
      "git push --rece=evil origin main",
      "git push --ex=evil origin main",
      "git push --e=evil origin main",
      "git push origin main --e evil",
      // rebase runs a shell command after each replayed commit
      "git rebase --exec evil main",
      "git rebase --exe=evil main",
      "git rebase main --exec=evil",
      "git rebase -x evil main",
      "git rebase -i -x evil main",
      "git rebase -ix evil main",
      "git rebase main -xevil",
      // --ex is the shortest abbreviation of --exec, and a short flag may sit in a cluster
      "git rebase --ex=evil main",
      "git rebase -qxevil main",
      "git rebase -fx evil main",
      "git rebase main -ix evil",
      "git rebase -qx evil main",
      "git rebase -iqx evil main",
      "git rebase main --ex evil",
      // a quoted or escaped flag reaches git unquoted
      "git rebase '-x' evil main",
      "git rebase \"-x\" evil main",
      "git rebase \\-x evil main",
      "git rebase main '-qxevil'",
      // ANSI-C quoting: the quote rule matches because its star absorbs the dollar sign
      "git rebase $'-x' evil main",
    ]) {
      assert.ok(matches(deny, cmd), `deny should match: ${cmd}`);
    }
    for (const cmd of ["git fetch origin", "git pull --rebase", "git push origin feature", "git fetch --recurse-submodules", "git push --set-upstream origin feature", "git diff --exit-code", "git commit --edit", "git pull --edit", "git rebase main", "git rebase --onto main A B", "git rebase --continue", "git rebase origin/fix-x"]) {
      assert.ok(!matches(deny, cmd), `deny must not match: ${cmd}`);
    }
  });

  it("stops a sandboxed command from planting a config an excluded git command would run", () => {
    for (const p of [
      "~/**/.git/config",
      "~/**/.git/config.worktree",
      "~/**/.git/worktrees/*/config.worktree",
      "~/**/.git/commondir",
      "~/**/.git/modules/**/config",
      "~/**/.git/modules/**/config.worktree",
      "~/**/.git/modules/**/hooks/**",
      "~/**/.git/hooks/**",
      "~/.config/git/**",
      // the todo of a rebase or a cherry-pick can hold an exec line that an excluded git runs:
      // in the main git dir, in a linked worktree's and in a submodule's, and the bare
      // directory too, so it cannot be replaced by a symlink
      ...["~/**/.git", "~/**/.git/worktrees/*", "~/**/.git/modules/**"].flatMap((base) =>
        ["rebase-merge", "rebase-apply", "sequencer"].flatMap((d) => [`${base}/${d}`, `${base}/${d}/**`]),
      ),
    ]) {
      assert.ok(sandbox.filesystem.denyWrite.includes(p), `denyWrite should list ${p}`);
    }
  });

  it("sets none of the keys that switch the repository guards off or open a hole", () => {
    for (const key of ["allowManagedHooksOnly", "allowManagedPermissionRulesOnly"]) {
      assert.ok(!(key in settings), `never set ${key}`);
    }
    for (const key of ["allowNestedUserNamespaces", "enableWeakerNestedSandbox", "enableWeakerNetworkIsolation", "allowAppleEvents"]) {
      assert.ok(!(key in sandbox), `never set sandbox.${key}`);
    }
    assert.ok(!("allowManagedDomainsOnly" in sandbox.network), "managed-only domains is a later stage");
  });
});

describe("managed settings: protected files", () => {
  it("denies edits of lockfiles and .git, which pnpm install and Dependabot write themselves", () => {
    for (const rule of ["Edit(**/pnpm-lock.yaml)", "Edit(**/package-lock.json)", "Edit(**/yarn.lock)", "Edit(**/.git/**)"]) {
      assert.ok(deny.includes(rule), `deny should list ${rule}`);
    }
  });

  it("does not deny the commands that rewrite a lockfile, and uses Edit rules, not Write ones", () => {
    for (const cmd of ["pnpm install", "pnpm install --frozen-lockfile", "npm install", "git commit -m x", "git push origin feature"]) {
      assert.ok(!matches(deny, cmd), `deny must not match: ${cmd}`);
    }
    // Claude Code matches Edit rules for Write, MultiEdit and NotebookEdit; a Write(path) rule matches nothing.
    for (const rule of deny) assert.ok(!/^(Write|MultiEdit|NotebookEdit)\(/.test(rule), `use Edit(...) instead of ${rule}`);
  });
});
