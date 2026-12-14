// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// The managed repository-scope hook (M3LI-13): writes and git writes stay inside a monte3l repository.
// The cases follow the checks that sent the first design back: V9 (threads with no repository and clone
// setup), V10 (the directory after an in-call cd or -C, as cloud threads run git) and V11 (a .git file,
// a submodule, an unreadable .git, no origin).

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { decide, findConfig, isMonte3lOrigin, originUrl, redirections, repoKey } from "../blueprint/claude/hooks/guard-repo-scope.mjs";
import { parse } from "../blueprint/claude/hooks/guard-git-options.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const settings = JSON.parse(fs.readFileSync(path.join(root, "blueprint/claude/managed-settings.json"), "utf8"));
const source = path.join(root, "blueprint/claude/hooks/guard-repo-scope.mjs");

// A home of its own with a workspace root of clones. The hook resolves real paths, so they have to exist.
const fixture = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "repo-scope-")));
after(() => fs.rmSync(fixture, { recursive: true, force: true }));
const HOME = path.join(fixture, "home");
const ROOT = path.join(HOME, "workspaces/monte3l");
const SCRATCH = path.join(fixture, "scratch");
const at = (...p) => path.join(ROOT, ...p);

function repo(dir, origin) {
  fs.mkdirSync(path.join(dir, ".git"), { recursive: true });
  const remote = origin ? `[remote "origin"]\n\turl = ${origin}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n` : "";
  fs.writeFileSync(path.join(dir, ".git/config"), `[core]\n\tbare = false\n${remote}`);
}
repo(at("app"), "git@github.com:monte3l/app.git");
repo(at("foreign"), "https://github.com/someone/else.git");
repo(at("fresh"), null);
repo(at("cloud"), "http://local_proxy@127.0.0.1:43123/git/monte3l/cloud");
// a linked worktree: .git is a file, and its gitdir holds no config, only commondir
fs.mkdirSync(at("app/.git/worktrees/wt"), { recursive: true });
fs.writeFileSync(at("app/.git/worktrees/wt/commondir"), "../..\n");
fs.mkdirSync(at("app/.claude/worktrees/wt"), { recursive: true });
fs.writeFileSync(at("app/.claude/worktrees/wt/.git"), `gitdir: ${at("app/.git/worktrees/wt")}\n`);
// a submodule: .git is a file with a relative gitdir, and the module keeps its own config
fs.mkdirSync(at("app/.git/modules/vendor"), { recursive: true });
fs.writeFileSync(at("app/.git/modules/vendor/config"), '[remote "origin"]\n\turl = https://github.com/someone/vendor.git\n');
fs.mkdirSync(at("app/vendor"), { recursive: true });
fs.writeFileSync(at("app/vendor/.git"), "gitdir: ../.git/modules/vendor\n");
// a .git file the hook cannot read as one
fs.mkdirSync(at("broken"), { recursive: true });
fs.writeFileSync(at("broken/.git"), "not a gitdir line\n");
fs.mkdirSync(at("plain"), { recursive: true });
fs.mkdirSync(path.join(HOME, ".claude"), { recursive: true });
fs.mkdirSync(SCRATCH, { recursive: true });
// links from outside the root into it, and from inside a repository out of it
fs.symlinkSync(ROOT, path.join(HOME, "clones"));
fs.symlinkSync(at("app"), path.join(HOME, "app-link"));

// project "": a session that started in no repository, whatever CLAUDE_PROJECT_DIR the test runner has
const WHERE = { home: HOME, roots: [ROOT], allow: [path.join(HOME, ".claude"), SCRATCH, at("app-cache")], project: "" };
const run = (tool, input, cwd = ROOT) => decide({ tool_name: tool, tool_input: input, cwd }, WHERE);
const write = (file, cwd) => run("Write", { file_path: file, content: "x" }, cwd);
const bash = (command, cwd) => run("Bash", { command }, cwd);
const deny = (reason, what) => assert.ok(reason, `should refuse: ${what}`);
const pass = (reason, what) => assert.equal(reason, null, `should allow: ${what} (${reason})`);

describe("guard-repo-scope: Write, Edit, NotebookEdit judge the target path", () => {
  it("allows a write inside a monte3l work tree, from any cwd", () => {
    pass(write(at("app/src/x.ts"), "/"), "app file");
    pass(run("Edit", { file_path: at("app/README.md"), old_string: "a", new_string: "b" }, SCRATCH), "edit");
    pass(run("NotebookEdit", { notebook_path: at("app/n.ipynb"), new_source: "" }), "notebook");
    pass(write(at("app/new/dir/file.md")), "a file in a directory that does not exist yet");
    pass(write(at("cloud/x")), "the git proxy origin of a cloud clone");
  });

  it("refuses a write in the root itself or in a folder under it that is no repository", () => {
    deny(write(at("notes.md")), "parent file");
    deny(write(at(".claude/settings.json")), "parent .claude");
    deny(write(at("plain/x.md")), "plain folder");
    deny(write("notes.md", ROOT), "relative path from the root");
    deny(run("NotebookEdit", { notebook_path: at("n.ipynb") }), "notebook in the root");
  });

  it("refuses a repository with a foreign origin, and allows one with no origin yet", () => {
    deny(write(at("foreign/x")), "foreign origin");
    pass(write(at("fresh/x")), "no origin");
  });

  it("follows a worktree's .git file through gitdir and commondir, and a submodule's to its own config", () => {
    pass(write(at("app/.claude/worktrees/wt/src/x.ts")), "worktree");
    deny(write(at("app/vendor/lib.js")), "a submodule whose origin is foreign");
  });

  it("resolves symlinks before it judges", () => {
    deny(write(path.join(HOME, "clones/notes.md"), "/"), "a link into the root");
    pass(write(path.join(HOME, "clones/app/x"), "/"), "a link into a repository");
    pass(write(path.join(HOME, "app-link/x"), "/"), "a link to a repository");
  });

  it("allows everything outside the roots and on the allow-list", () => {
    pass(write(path.join(HOME, "elsewhere/x")), "outside the roots");
    pass(write(path.join(SCRATCH, "x")), "scratch");
    pass(write("~/.claude/plans/p.md"), "~/.claude");
    pass(write(at("app-cache/x")), "an allow-listed path under the root wins");
  });

  it("judges an allow-listed path by where it leads, so a link from the allow-list into the root is refused", () => {
    fs.symlinkSync(ROOT, path.join(SCRATCH, "into-root"));
    deny(write(path.join(SCRATCH, "into-root/notes.md"), "/"), "scratch link to the root");
    pass(write(path.join(SCRATCH, "into-root/app/x"), "/"), "scratch link into a repository");
  });

  it("fails open on a .git it cannot read, a missing path and an unknown tool", () => {
    pass(write(at("broken/x")), "unreadable .git");
    pass(run("Write", {}), "no file_path");
    pass(run("Read", { file_path: at("notes.md") }), "a tool it does not judge");
    pass(decide(null, WHERE), "no payload");
    pass(decide({ tool_name: "Write", tool_input: null }, WHERE), "null input");
  });
});

describe("guard-repo-scope: Bash judges git writes and redirections where they run", () => {
  it("refuses a git write in the root and allows it in a repository (V10: cd and -C in the call)", () => {
    deny(bash("git commit -m x", ROOT), "commit in the root");
    pass(bash("git commit -m x", at("app")), "commit in a repository");
    pass(bash(`cd ${at("app")} && git commit -m x`, "/workspace-like"), "cd into the clone first, as cloud threads do");
    pass(bash(`git -C ${at("app")} add .`, ROOT), "git -C into the clone");
    pass(bash(`env -C ${at("app")} git add .`, ROOT), "env -C into the clone");
    deny(bash(`cd ${at("app")} && cd .. && git add .`, "/"), "cd back up to the root");
    deny(bash(`git -C ${at("app")} -C .. add .`, "/"), "a second -C relative to the first");
    deny(bash(`cd ${at("foreign")}; git push`, "/"), "a foreign repository");
    pass(bash("cd app && git push", ROOT), "relative cd from the root");
  });

  it("passes git reads, clone setup and everything that is not a git write (V9)", () => {
    pass(bash("git status && git log -1 && git diff", ROOT), "reads");
    pass(bash(`mkdir -p ${at("new")} && git clone https://github.com/monte3l/new ${at("new")}`, "/"), "clone setup");
    pass(bash("git init x", ROOT), "init is not an excluded write");
    pass(bash("ls -la && cat README.md", ROOT), "plain commands");
  });

  // M3L-333: a thread sets up its clone from a folder that is no repository, and cloud threads run git as
  // `cd /root/x && git ...` with the payload's cwd at /workspace: the landing directory decides, not the cwd.
  it("allows clone setup from the scratchpad, /tmp-like folders, ~/.claude and the package caches", () => {
    const url = "https://github.com/monte3l/app";
    pass(bash(`git clone ${url} ${path.join(SCRATCH, "app")}`, SCRATCH), "a clone into the scratchpad");
    pass(bash(`cd ${path.join(SCRATCH, "app")} && git checkout -b x && git add -A`, ROOT), "git writes in a scratch clone");
    pass(bash(`git -C ${path.join(SCRATCH, "app")} push`, ROOT), "git -C into a scratch clone, from the root");
    pass(bash(`git clone ${url} ${at("new")}`, SCRATCH), "a clone into the root, run from the scratchpad");
    pass(bash(`echo x > ${path.join(HOME, ".claude/plans/p.md")}`, ROOT), "a redirection into ~/.claude from the root");
    pass(bash(`echo x > ${at("app-cache/pkg.json")}`, ROOT), "an allow-listed cache under the root");
    deny(bash(`cd ${SCRATCH} && cd ${ROOT} && git add .`, SCRATCH), "back from the scratchpad to the root");
  });

  it("judges where a cloud-style call lands, whatever the payload's cwd (V10)", () => {
    pass(bash(`cd ${at("cloud")} && git add -A`, ROOT), "a cloud clone from the root as cwd");
    deny(bash(`cd ${at("plain")} && git add -A`, at("app")), "a cwd in a repository does not cover a cd out of it");
    deny(bash(`git -C ${at("foreign")} commit -m x`, at("app")), "nor a -C into a foreign repository");
    deny(bash(`echo x > ${at("notes.md")}`, at("app")), "nor an absolute redirection into the root");
  });

  it("follows a linked worktree's .git file for git writes too (V11)", () => {
    const wt = at("app/.claude/worktrees/wt");
    pass(bash(`cd ${wt} && git add -A`, ROOT), "cd into a worktree");
    pass(bash(`git -C ${wt} push -u origin x`, ROOT), "git -C into a worktree");
    pass(bash("git add .", wt), "a worktree as the cwd");
    deny(bash(`git -C ${at("app/vendor")} commit -m x`, ROOT), "a submodule with a foreign origin");
    pass(bash(`git -C ${at("broken")} commit -m x`, ROOT), "an unreadable .git file fails open");
  });

  it("stops judging git once the directory comes from something it cannot see", () => {
    pass(bash('cd "$CLONE" && git commit -m x', ROOT), "cd to a variable");
    pass(bash("cd - && git commit -m x", ROOT), "cd -");
    pass(bash("popd && git add .", ROOT), "popd");
    deny(bash(`cd "$CLONE" && cd ${ROOT} && git add .`, "/"), "an absolute cd after it is judged again");
  });

  it("judges redirections from the directory the command runs in", () => {
    deny(bash("echo hi > notes.md", ROOT), "redirect into the root");
    deny(bash(`echo hi >>${at("plain/x")}`, "/"), "append without a space");
    deny(bash(`cat <<EOF > ${at("x.md")}\nhi\nEOF`, "/"), "heredoc into the root");
    pass(bash("echo hi > notes.md", at("app")), "redirect inside a repository");
    pass(bash(`cd ${at("app")} && echo hi > notes.md`, ROOT), "redirect after cd");
    pass(bash("ls 2>/dev/null >&2", ROOT), "descriptors and /dev");
    pass(bash('echo hi > "$OUT"', ROOT), "a target from an expansion");
  });

  it("looks into bash -c, sh -c, eval and env -S", () => {
    deny(bash("bash -c 'git commit -m x'", ROOT), "bash -c");
    deny(bash("sh -lc \"git add .\"", ROOT), "sh -lc");
    deny(bash("eval git add .", ROOT), "eval");
    deny(bash("env -S 'git add .'", ROOT), "env -S");
    pass(bash(`bash -c 'cd ${at("app")} && git commit -m x'`, ROOT), "cd inside bash -c");
  });

  it("fails open on a command it cannot read", () => {
    pass(bash('git commit -m "unterminated', ROOT), "unterminated quote: guard-git-options denies it, this hook does not");
    pass(run("Bash", { command: 42 }), "a command that is not text");
  });

  it("reads redirection words the way the parser leaves them", () => {
    const targets = (cmd) => parse(cmd).flatMap(redirections);
    assert.deepEqual(targets("echo a > f; echo b >>g; echo c 2>h &>i >&2 >/dev/null"), ["f", "g", "h", "i"]);
  });
});

describe("guard-repo-scope: folder-access device tools (untested against a live thread)", () => {
  const device = (command) => run("mcp__remote-devices__device_bash", { command });
  it("refuses a git write anywhere in a device_bash command, whatever the directory", () => {
    deny(device("git commit -m x"), "a plain git write");
    deny(device("cd ~/workspaces/monte3l/app && git push origin main"), "push after cd");
    deny(device("bash -c 'git add .'"), "bash -c");
    deny(device('git commit -m "unterminated'), "a command it cannot parse still names a git write");
    pass(device("git status && ls ~/workspaces/monte3l"), "reads");
    pass(device("cat notes.txt"), "plain");
  });

  // M3L-265: a shell write through device_bash is refused where device_commit_files is
  it("refuses a shell write to a path under ~/workspaces/monte3l, as device_commit_files does", () => {
    deny(device("echo x > ~/workspaces/monte3l/app/README.md"), "redirection");
    deny(device("echo x >>/Users/someone/workspaces/monte3l/app/f"), "append without a space");
    deny(device('printf x > "$HOME/workspaces/monte3l/app/f"'), "a target with an expansion in front");
    deny(device("echo x | tee -a ~/workspaces/monte3l/app/f"), "tee");
    deny(device("sed -i 's/a/b/' ~/workspaces/monte3l/app/f"), "sed -i");
    deny(device("sed -i.bak -e s/a/b/ ~/workspaces/monte3l/app/f"), "sed -i.bak -e");
    deny(device("perl -pi -e 's/a/b/' ~/workspaces/monte3l/app/f"), "perl -pi -e");
    deny(device("rm -rf ~/workspaces/monte3l/app/dist"), "rm");
    deny(device("touch ~/workspaces/monte3l/notes.md"), "a file in the folder that holds the clones");
    deny(device("mv ~/workspaces/monte3l/app/f /tmp/f"), "mv out of a repository");
    deny(device("cp /tmp/f ~/workspaces/monte3l/app/"), "cp into a repository");
    deny(device("cp -t ~/workspaces/monte3l/app /tmp/f"), "cp -t");
    deny(device("dd if=/dev/zero of=~/workspaces/monte3l/app/f count=1"), "dd of=");
    deny(device("curl -o ~/workspaces/monte3l/app/f https://example.com"), "curl -o");
    deny(device("find ~/workspaces/monte3l/app -name '*.log' -delete"), "find -delete");
    deny(device("cd ~/workspaces/monte3l/app && echo x > f"), "a relative path after cd");
    deny(device("cd ~/workspaces/monte3l && cd app && sed -i s/a/b/ f"), "relative cd after an absolute one");
    deny(device("env -C ~/workspaces/monte3l/app touch f"), "env -C");
    deny(device("bash -c 'echo x > ~/workspaces/monte3l/app/f'"), "bash -c");
    deny(device("eval 'rm ~/workspaces/monte3l/app/f'"), "eval");
    deny(device("cd ~/workspaces/monte3l/app; echo \"x > ~/workspaces/monte3l/app/f"), "a command it cannot parse that names a write there");
  });

  it("passes device reads and device writes outside the clones", () => {
    pass(device("cat ~/workspaces/monte3l/app/README.md && grep -r x ~/workspaces/monte3l"), "reads");
    pass(device("cp ~/workspaces/monte3l/app/f /tmp/f"), "cp out of a repository is a read there");
    pass(device("cd ~/workspaces/monte3l/app && cat f > /tmp/out 2>/dev/null"), "a redirection outside after cd");
    pass(device("echo x > /tmp/x && rm -f /tmp/x && touch ~/notes.md"), "writes elsewhere");
    pass(device("sed 's/a/b/' ~/workspaces/monte3l/app/f > /tmp/f"), "sed without -i only reads");
    pass(device("find ~/workspaces/monte3l -name '*.md'"), "find without -delete");
    pass(device("echo x > ~/workspaces/monte3l-archive/f"), "a folder that only starts with the name");
    pass(device("cd ~/workspaces/monte3l/app && cd /tmp && echo x > f"), "cd out again");
    pass(device("echo x > f"), "a relative path with no cd: the device's directory is not known here");
  });

  // M3L-265 follow-up: folder access reaches a connected folder through its mount on the device, so the
  // workspaces/monte3l test alone let every write through. Each mount form, with each kind of write.
  const MOUNTS = ["$HOME/mnt/m3l-dev", "~/mnt/m3l-dev", "/sessions/abc123/mnt/m3l-dev", "${HOME}/mnt/.github", "~/mnt/monte3l"];
  it("refuses a shell write under the mount of an org repository folder, in every mount form", () => {
    for (const m of MOUNTS) {
      deny(device(`echo x > ${m}/README.md`), `redirection to ${m}`);
      deny(device(`echo x | tee ${m}/f`), `tee to ${m}`);
      deny(device(`sed -i 's/a/b/' ${m}/f`), `sed -i in ${m}`);
      deny(device(`cp /tmp/f ${m}/f`), `cp into ${m}`);
      deny(device(`rm -rf ${m}/dist`), `rm in ${m}`);
      deny(device(`cd ${m} && echo x > f`), `a relative path after cd into ${m}`);
    }
    deny(device('printf x > "$HOME/mnt/m3l-dev/f"'), "a quoted target");
    deny(device("cd /sessions/abc123/mnt && cd m3l-dev && touch f"), "relative cd into the mount");
    deny(device("bash -c 'rm ~/mnt/m3l-dev/f'"), "bash -c");
    deny(device("cd ~/mnt/m3l-dev; echo \"x > ~/mnt/m3l-dev/f"), "a command it cannot parse that names a write there");
    deny(device('echo "x >~/mnt/m3l-dev/f'), "a command it cannot parse, with no space after >");
    deny(device("touch ~/mnt/x/../m3l-dev/f"), "a path with .. is normalized first");
    deny(device("touch ~/mnt/code/m3l-dev/f"), "a repository inside a connected parent folder");
    deny(device("rm -rf /sessions/abc123/mnt/Projects/monte3l/m3l-dev/dist"), "deeper still");
  });

  it("judges a long command it cannot parse in linear time", () => {
    // Every `(~/mnt/` is a place the fallback regex can start; it must not rescan to the end from each.
    const start = performance.now();
    pass(device(`echo "x rm ${"(~/mnt/".repeat(30000)}`), "no repository folder named");
    assert.ok(performance.now() - start < 500, `took ${Math.round(performance.now() - start)} ms`);
  });

  it("passes the session's outputs folder, /tmp, another connected folder and reads of a mounted repository", () => {
    pass(device("echo x > /sessions/abc123/mnt/outputs/report.md"), "the session's outputs folder");
    pass(device("cp ~/mnt/m3l-dev/README.md /sessions/abc123/mnt/outputs/README.md"), "a copy out to outputs");
    pass(device("cd /sessions/abc123/mnt/outputs && echo x > f"), "a relative write after cd into outputs");
    pass(device("echo x > /tmp/x && sed -i s/a/b/ /tmp/x"), "/tmp");
    pass(device("mv ~/mnt/Documents/a.pdf ~/mnt/Documents/archive/"), "another connected folder is reorganized");
    pass(device("cat ~/mnt/m3l-dev/README.md && grep -r x $HOME/mnt/m3l-dev"), "reads");
    pass(device("echo x > ~/mnt/notes-m3l-dev/f"), "a folder that only contains the name");
    pass(device("echo x > ~/mnt/other-project/.github/workflows/ci.yml"), "another project's own .github folder");
  });

  it("refuses a device_commit_files path under ~/workspaces/monte3l, at any depth of the input", () => {
    const commit = (input) => run("mcp__remote-devices__device_commit_files", input);
    deny(commit({ files: [{ devicePath: "~/workspaces/monte3l/app/README.md", content: "x" }] }), "tilde path");
    deny(commit({ devicePath: "/Users/someone/workspaces/monte3l/notes.md" }), "absolute path");
    pass(commit({ files: [{ devicePath: "~/Documents/notes.md" }] }), "elsewhere on the device");
    pass(commit({ files: [{ devicePath: "~/workspaces/monte3l-archive/x" }] }), "a folder that only starts with the name");
    deny(commit({ files: [{ devicePath: "/sessions/abc123/mnt/m3l-dev/README.md" }] }), "a mounted repository folder");
    pass(commit({ files: [{ devicePath: "/sessions/abc123/mnt/outputs/report.md" }] }), "the session's outputs folder");
  });
});

// M3L-335: one thread, one repository. The session's repository is where it started (CLAUDE_PROJECT_DIR).
describe("guard-repo-scope: a session that started in a repository stays in it", () => {
  repo(at("other"), "https://github.com/monte3l/other.git");
  repo(at("app-copy"), "https://github.com/monte3l/app"); // a second clone of app, over https
  const from = (project) => ({ ...WHERE, project });
  const as = (project, tool, input, cwd) => decide({ tool_name: tool, tool_input: input, cwd }, from(project));
  const writeAs = (project, file, cwd = project) => as(project, "Write", { file_path: file, content: "x" }, cwd);
  const bashAs = (project, command, cwd = project) => as(project, "Bash", { command }, cwd);
  const wt = at("app/.claude/worktrees/wt");

  it("allows the session's own repository, its linked worktrees and another clone with the same origin", () => {
    pass(writeAs(at("app"), at("app/src/x.ts")), "same repository");
    pass(writeAs(at("app"), path.join(wt, "src/x.ts")), "a worktree of it, from the main checkout");
    pass(writeAs(wt, at("app/README.md")), "the main checkout, from a session started in a worktree");
    pass(bashAs(at("app"), `git -C ${wt} add -A`), "git in its worktree");
    pass(writeAs(at("app"), at("app-copy/x")), "another clone of the same origin");
    pass(writeAs(at("app/src"), at("app/x")), "a session started in a subfolder of it");
  });

  it("refuses another monte3l repository, whatever the cwd, with a reason that names both", () => {
    const reason = writeAs(at("app"), at("other/README.md"));
    deny(reason, "a Write to another repository");
    assert.match(reason, /monte3l\/other, not in the repository this session started in \(monte3l\/app\)/);
    deny(bashAs(at("app"), `cd ${at("other")} && git add -A`), "a cd into it");
    deny(bashAs(at("app"), `git -C ${at("other")} commit -m x`), "git -C into it");
    deny(bashAs(at("app"), `echo x > ${at("other/f")}`), "a redirection into it");
    deny(bashAs(at("app"), "git add -A", at("other")), "the payload's cwd moved there: the starting folder still decides");
    deny(writeAs(at("app"), at("fresh/x")), "a repository with no origin yet");
    deny(writeAs(at("fresh"), at("app/x")), "from a session in a repository with no origin");
    pass(writeAs(at("fresh"), at("fresh/x")), "that repository itself");
  });

  it("keeps today's rule when the session started in no repository, and leaves reads and the allow-list alone", () => {
    for (const project of [ROOT, at("plain"), SCRATCH, "/workspace-like", ""]) {
      pass(writeAs(project, at("app/x"), ROOT), `any monte3l repository from ${project || "no project"}`);
      pass(writeAs(project, at("other/x"), ROOT), `another one from ${project || "no project"}`);
      deny(writeAs(project, at("notes.md"), ROOT), `still not the root from ${project || "no project"}`);
    }
    pass(bashAs(at("app"), `cat ${at("other/README.md")} && git -C ${at("other")} log -1`), "reads of another repository");
    pass(writeAs(at("app"), path.join(SCRATCH, "x")), "the scratchpad");
    pass(bashAs(at("app"), `git clone https://github.com/monte3l/other ${path.join(SCRATCH, "other")} && cd ${path.join(SCRATCH, "other")} && git add -A`), "a scratch clone of another repository");
    deny(writeAs(at("app"), at("foreign/x")), "a foreign origin is still refused");
  });

  it("does not change the device tools, and fails open on a starting repository it cannot read", () => {
    pass(as(at("app"), "mcp__remote-devices__device_bash", { command: "echo x > /tmp/f" }, at("app")), "device_bash elsewhere");
    pass(writeAs(at("broken"), at("other/x"), ROOT), "an unreadable .git where the session started");
    deny(writeAs(at("broken"), at("notes.md"), ROOT), "which still leaves the root refused");
    deny(writeAs(at("broken"), at("plain/x"), ROOT), "and a folder that is no repository");
    deny(as(at("broken"), "mcp__remote-devices__device_bash", { command: "git push" }, ROOT), "and the device tools judged");
  });

  it("treats a submodule of the session's repository as another repository unless its origin is the same", () => {
    deny(writeAs(at("app"), at("app/vendor/lib.js")), "a submodule with its own origin");
  });

  it("reads owner/name from every origin form", () => {
    for (const url of ["git@github.com:monte3l/App.git", "https://github.com/monte3l/app", "ssh://git@github.com/monte3l/app.git/", "http://local_proxy@127.0.0.1:1234/git/monte3l/app"]) {
      assert.equal(repoKey(url), "monte3l/app", url);
    }
    assert.equal(repoKey("https://github.com/monte3l/.github"), "monte3l/.github");
    assert.equal(repoKey(""), null);
  });
});

describe("guard-repo-scope: repository detection helpers", () => {
  it("reads the origin url of a config as text", () => {
    assert.equal(originUrl('[core]\n\tbare = false\n[remote "upstream"]\n\turl = a\n[remote "origin"]\n\turl = b\n'), "b");
    assert.equal(originUrl('[remote "origin"]\n\tfetch = x\n'), null);
    assert.equal(originUrl(""), null);
  });

  it("knows a monte3l origin over https, ssh and the cloud git proxy, and nothing else", () => {
    for (const url of ["git@github.com:monte3l/.github.git", "https://github.com/monte3l/m3l-design", "ssh://git@github.com/monte3l/x.git", "http://local_proxy@127.0.0.1:1234/git/monte3l/x"]) {
      assert.ok(isMonte3lOrigin(url), url);
    }
    for (const url of ["https://github.com/monte3lx/a", "https://gitlab.com/monte3l/a", "https://github.com/someone/monte3l", "http://example.com/git/monte3l/x"]) {
      assert.ok(!isMonte3lOrigin(url), url);
    }
  });

  it("does not walk above the root, so a .git around the clones does not count", () => {
    repo(HOME, "git@github.com:monte3l/dotfiles.git");
    try {
      assert.equal(findConfig(at("plain"), ROOT), null);
      deny(write(at("plain/x")), "a repository above the root");
    } finally {
      fs.rmSync(path.join(HOME, ".git"), { recursive: true, force: true });
    }
  });
});

describe("guard-repo-scope: the hook as Claude Code runs it", () => {
  // Only paths that exist on every machine: the real roots are ~/workspaces/monte3l, /workspace and /root.
  const payload = (command, cwd) => JSON.stringify({ tool_name: "Bash", tool_input: { command }, cwd });
  const decision = (out) => (out.stdout ? JSON.parse(out.stdout).hookSpecificOutput : null);

  it("prints one deny decision for a refused call, nothing otherwise, and always exits 0", () => {
    const script = (input) => spawnSync(process.execPath, [source], { input, encoding: "utf8" });
    const bad = script(payload("cd /workspace && git commit -m x", "/"));
    assert.equal(bad.status, 0);
    assert.equal(decision(bad).permissionDecision, "deny");
    assert.match(decision(bad).permissionDecisionReason, /^monte3l managed policy: git commit: /);
    const good = script(payload("git commit -m x", os.tmpdir()));
    assert.equal(good.status, 0);
    assert.equal(good.stdout, "");
    const unreadable = script("{not json");
    assert.equal(unreadable.status, 0);
    assert.equal(unreadable.stdout, "", "an unreadable payload fails open");
  });

  it("does the same through the command embedded in managed-settings.json, with the parser loaded once", () => {
    const entry = settings.hooks?.PreToolUse?.find((e) => e.matcher.split("|").includes("Write"))?.hooks?.[0];
    assert.ok(entry, "managed-settings.json should carry the repository-scope hook: run node bin/managed-hook.mjs --write");
    assert.equal(entry.onFailure, undefined, "this hook fails open, so a hook that cannot start must not block");
    const code = /^node --input-type=module -e "(.*)"$/s.exec(entry.command)?.[1];
    assert.ok(code, 'the command should be node --input-type=module -e "..."');
    assert.doesNotMatch(code, /["`$\\]/, "nothing the shell would read inside the double quotes");
    const inline = (input) => spawnSync(process.execPath, ["--input-type=module", "-e", code], { input, encoding: "utf8" });
    // a command guard-git-options would also refuse: only this hook's decision may be printed
    const bad = inline(payload("git -c x=y commit -m x", "/workspace"));
    assert.equal(bad.status, 0);
    assert.equal(decision(bad).permissionDecision, "deny");
    assert.match(decision(bad).permissionDecisionReason, /the folder that holds the clones/);
    assert.equal(inline(payload("git commit -m x", os.tmpdir())).stdout, "");
    assert.equal(inline(JSON.stringify({ tool_name: "mcp__remote-devices__device_bash", tool_input: { command: "git push" } })).stdout.length > 0, true);
    const deviceWrite = (command) => decision(inline(JSON.stringify({ tool_name: "mcp__remote-devices__device_bash", tool_input: { command } })));
    assert.match(deviceWrite("echo x > ~/workspaces/monte3l/app/f").permissionDecisionReason, /a write to .* through folder access/);
    assert.equal(deviceWrite("echo x > /tmp/f"), null);
  });

  it("is matched for Bash, the file tools and both device tools", () => {
    const entry = settings.hooks.PreToolUse.find((e) => e.matcher.split("|").includes("Write"));
    assert.deepEqual(entry.matcher.split("|").sort(), ["Bash", "Edit", "NotebookEdit", "Write", "mcp__remote-devices__device_bash", "mcp__remote-devices__device_commit_files"].sort());
  });
});
