// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { EXCLUDED_SUBCOMMANDS, evaluate } from "../blueprint/claude/hooks/guard-git-options.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const settings = JSON.parse(fs.readFileSync(path.join(root, "blueprint/claude/managed-settings.json"), "utf8"));

// A home of its own, with a directory outside it and a symlink from inside it to outside, so the result
// does not depend on the machine. The hook resolves real paths, so they have to exist.
const fixture = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "git-options-")));
const HOME = path.join(fixture, "home");
const OUT = path.join(fixture, "outside/x");
for (const d of ["home/work/repo", "home/work/other", "outside/x"]) fs.mkdirSync(path.join(fixture, d), { recursive: true });
fs.symlinkSync(OUT, path.join(HOME, "work/link"));
// a link outside home that points into it: `cd outside/tohome/..` goes to the parent of the link on paper
fs.symlinkSync(path.join(HOME, "work/other"), path.join(fixture, "outside/tohome"));
after(() => fs.rmSync(fixture, { recursive: true, force: true }));
const WHERE = { cwd: path.join(HOME, "work/repo"), home: HOME };
const denied = (cmd) => assert.ok(evaluate(cmd, WHERE).deny, `should deny: ${cmd}`);
const allowed = (cmd) => assert.equal(evaluate(cmd, WHERE).deny, null, `should allow: ${cmd} (${evaluate(cmd, WHERE).deny})`);

describe("guard-git-options: spellings the old deny globs were written for", () => {
  it("denies a helper program named for fetch, pull and push, with any abbreviation", () => {
    for (const cmd of [
      "git fetch --upload-pack=evil origin",
      "git fetch origin --upload-pack evil",
      "git pull --upload-pack=evil",
      "git push --receive-pack=evil origin main",
      "git push origin main --exec=evil",
      "git fetch --upl=evil origin",
      "git fetch --uploa evil",
      "git push --rece=evil origin main",
      "git push --ex=evil origin main",
      "git push --e=evil origin main",
      "git push origin main --e evil",
    ]) denied(cmd);
  });

  it("denies rebase --exec in every spelling", () => {
    for (const cmd of [
      "git rebase --exec evil main",
      "git rebase --exe=evil main",
      "git rebase main --exec=evil",
      "git rebase --ex=evil main",
      "git rebase main --ex evil",
      "git rebase -x evil main",
      "git rebase -i -x evil main",
      "git rebase -ix evil main",
      "git rebase main -xevil",
      "git rebase -qxevil main",
      "git rebase -fx evil main",
      "git rebase main -ix evil",
      "git rebase -qx evil main",
      "git rebase -iqx evil main",
    ]) denied(cmd);
  });

  it("denies a quoted, escaped or ANSI-C quoted flag, which reaches git unquoted", () => {
    for (const cmd of [
      "git rebase '-x' evil main",
      'git rebase "-x" evil main',
      "git rebase \\-x evil main",
      "git rebase main '-qxevil'",
      "git rebase $'-x' evil main",
      "git rebase $'\\x2dx' evil main",
      "git rebase '--ex'ec evil main",
      "git rebase --e\\xec evil main",
    ]) denied(cmd);
  });

  it("allows the ordinary forms", () => {
    for (const cmd of [
      "git fetch origin",
      "git pull --rebase",
      "git push origin feature",
      "git fetch --recurse-submodules",
      "git push --set-upstream origin feature",
      "git diff --exit-code",
      "git commit --edit",
      "git pull --edit",
      "git grep --extended-regexp foo",
      "git rebase main",
      "git rebase --onto main A B",
      "git rebase --continue",
      "git rebase --abort",
      "git rebase origin/fix-x",
      "git rebase origin/fix-ex",
      "git rebase -i main",
      "git rebase --autosquash -i main",
      "git commit -s -m x",
      "git push -u origin feature",
    ]) allowed(cmd);
  });
});

describe("guard-git-options: what a text match cannot see", () => {
  it("denies an option that comes from an expansion", () => {
    for (const cmd of [
      "git rebase $FLAG main",
      'git rebase "$FLAG" main',
      'git rebase "$(echo -x)" evil main',
      "git rebase `echo -x` evil main",
      "git rebase --${NAME} evil main",
      "git rebase --ex$S evil main",
      "git rebase --{exec,x} evil main",
      "git rebase --ex* main",
      "git fetch $OPT origin",
      'git push origin "$(git branch --show-current)"',
      // a value option of another subcommand does not make the next word a value (security review)
      "git rebase -m $X main",
      "git rebase -F $X main",
      "git rebase -o $X main",
      "git fetch -m $X origin",
      "git fetch --message $X origin",
      "git rebase --message $X main",
      "git fetch --onto $X origin",
      "git push --onto $X origin main",
      "git pull -F $X",
      // -S (gpg-sign) takes an optional, attached value only (security review)
      "git rebase -S $X main",
      "git merge -S $X topic",
      "git pull -S $X",
      "git cherry-pick -S $X A",
      "git revert -S $X A",
    ]) denied(cmd);
  });

  it("allows an expansion that sits inside a value", () => {
    for (const cmd of [
      'git commit -s -m "$(cat <<\'EOF\'\nfix: x\nEOF\n)"',
      'git merge -m "$msg" topic',
      'git push --push-option="$x" origin main',
      'git rebase --onto "$base" A B',
      'git merge --message "$m" topic',
      'git merge -F "$f" topic',
      'git push -o "$opt" origin main',
      'git push --push-option "$opt" origin main',
      'git cherry-pick --mainline "$n" A',
      "git rebase origin/$branch",
      'git -C "$dir" status',
    ]) allowed(cmd);
  });

  it("denies a directory outside home, or from an expansion, for an excluded git (security review)", () => {
    for (const cmd of [
      `git -C ${OUT} add f`,
      `git -C ${OUT} commit -m y`,
      "git -C ../../../outside/x fetch",
      `git -C ${HOME}/work/link add f`, // a symlink inside home that points outside
      `git -C ${HOME}/../outside/x push origin main`,
      `git -C ${HOME}/work/missing add f`, // may be made earlier in the call
      "git -C ~root/x add f",
      'git -C "$dir" rebase main',
      "git -C $(mktemp -d) add f",
      `cd ${OUT} && git add f`,
      `pushd ${OUT}; git commit -m y`,
      'cd "$d"; git push',
      "cd -; git add f",
      "popd; git add f",
    ]) denied(cmd);
  });

  it("does not trust a relative path once the call changes directory, nor CDPATH, nor env -C (security review)", () => {
    for (const cmd of [
      // the second cd is relative to the first, not to the directory the hook sees
      `cd ${HOME}/work/other && cd ../../../outside/x && git add f`,
      `cd ${HOME}/work/other && git -C ../repo add f`,
      `cd ${HOME}/work/other && cd ../repo && git commit -m y`,
      "cd other && git add f",
      `CDPATH=${OUT} cd . && git add f`,
      "export CDPATH=/tmp; git add f",
      `env -C ${OUT} git add f`,
      `env --chdir=${OUT} git add f`,
      `env -C${OUT} git add f`,
      `env --chdir ${OUT} git commit -m y`,
      "env -C ../../../outside/x git add f",
      'env -C "$d" git add f',
    ]) denied(cmd);
  });

  it("follows a symlink before it applies .., and reads each -C relative to the one before (security review)", () => {
    for (const cmd of [
      // link points outside home: the kernel goes to the parent of the target, not of the link
      `git -C ${HOME}/work/link/.. add f`,
      `git -C ${HOME}/work/link/../x add f`,
      "git -C ../link/.. add f",
      `git -C ${HOME}/work/other -C ../link add f`,
      `git -C ${HOME}/work/other -C ../../../../outside/x add f`,
      "git -C ../other -C ../repo add f",
    ]) denied(cmd);
    allowed(`git -C ${HOME}/work/other/../repo add f`);
    allowed(`git -C ${HOME}/work/repo -C ${HOME}/work/other add f`);
  });

  it("judges a cd both ways: bash collapses .. on paper, the kernel follows the link first (security review)", () => {
    for (const cmd of [
      `cd ${fixture}/outside/tohome/.. && git add f`, // on paper: outside. Followed: inside home
      `cd ${HOME}/work/link/.. && git add f`, // on paper: inside home. Followed: outside
      `pushd ${fixture}/outside/tohome/..; git commit -m y`,
    ]) denied(cmd);
    allowed(`git -C ${fixture}/outside/tohome/.. add f`); // git -C is followed: ~/work/other/.. is ~/work, inside home
    allowed(`cd ${HOME}/work/other/.. && git add f`);
  });

  it("reads a here-document tag and body the way bash does (security review)", () => {
    // a backslash in a double-quoted tag stays unless it comes before $ ` " \ or a newline
    denied('cat <<"E\\OF"\nhi\nEOF\ngit rebase -x evil main');
    denied('cat <<"E\\OF"\nhi\nE\\OF\ngit rebase -x evil main');
    allowed('cat <<"E\\OF"\nhi\nE\\OF\ngit status'); // it closed on E\OF, so git status follows the body
    // an unquoted body joins a line ending in a backslash with the next, and that joined line is the delimiter
    denied("cat <<EOF\nhi\nE\\\nOF\ngit rebase -x evil main");
    allowed("cat <<EOF\nhi\nE\\\nOF\ngit status");
    allowed("cat <<'EOF'\nhi\nE\\\nOF\nEOF\ngit status"); // quoted: no joining, so it closes on the second EOF
  });

  it("reads << in arithmetic as a shift, not a here-document, and still sees a substitution in it (security review)", () => {
    for (const cmd of [
      "echo $((1 <<X\n$(git rebase -x evil main)\nX\n))",
      "((1<<X))\ngit rebase -x evil main\nX",
      "for ((i = 1 << X; i < 3; i++)); do :; done\ngit rebase -x evil main\nX",
      "echo $(( $(git rebase -x evil main) + 1 ))",
      "((x = $(git rebase -x evil main)))",
      "echo $(( `git rebase -x evil main` ))",
      // not arithmetic by bash's rule (the paren closing the second ( is not at once followed by )): subshells that run
      "((git rebase -x evil main); (true))",
      "((git rebase -x evil main) )",
      "((true); git rebase -x evil main)",
      "echo $((git rebase -x evil main); true)",
      "echo $((git rebase -x evil main) )",
      "cat <((git rebase -x evil main))", // a process substitution, not arithmetic
      "cat <<<x <((git rebase -x evil main))",
    ]) denied(cmd);
    for (const cmd of [
      "((n = (1 + 2) << 3))\ngit status",
      "echo $(( (1 + 2) << 3 )) && git status",
      "echo $((1 << 2)) && git status",
      "((n = 1 << 3))\ngit status",
      'git commit -s -m "$(( 1 << 2 ))"',
      "git tag -a v1 -m \"$(( 2 << 1 ))\"\ngit status",
    ]) allowed(cmd);
  });

  it("finds the end of a substitution the way bash does: ANSI-C quotes, nested quotes, backticks (security review)", () => {
    // $'a\')b' is the text a')b, so the paren inside it does not close anything
    allowed("git tag -a v1 -m \"$(echo $'a\\')b')\" && git status");
    allowed("git commit -s -m \"$(echo $'x\\'' )\"");
    // the quotes of a substitution inside double quotes are its own
    allowed('git tag -a v1 -m "$(echo "$(echo ")")")" && git status');
    // a paren in a backtick body is part of that body
    allowed("git tag -a v1 -m \"$(echo `echo ')'`)\" && git status");
    // and what follows is still read, so a command after such a construct is seen
    denied("echo $(echo $'a\\')b')\ngit rebase -x evil main");
    denied('echo "$(echo "$(echo ")")")"; git rebase -x evil main');
    denied("echo $(echo `echo ')'`); git rebase -x evil main");
  });

  it("applies the arithmetic rule inside here-document bodies and arithmetic too (security review)", () => {
    for (const cmd of [
      "cat <<EOF\n$((git rebase -x evil main); true)\nEOF",
      "cat <<EOF\n$((git rebase -x evil main) )\nEOF",
      "cat <<EOF\n$(( $(git rebase -x evil main) ))\nEOF",
      "cat <<EOF\n$(git rebase -x evil main)\nEOF",
      "echo $(( 1 + $((git rebase -x evil main); echo 1) ))",
      "echo $(( 1 + $(( $(git rebase -x evil main) )) ))",
    ]) denied(cmd);
    allowed("cat <<EOF\n$((1 << 2)) and $(( (1 + 2) * 3 ))\nEOF\ngit status");
    allowed("echo $(( 1 + $((2 << 1)) )) && git status");
  });

  it("refuses a quote inside arithmetic, where parser and shell could disagree, when git is in the call (security review)", () => {
    for (const cmd of ["echo $((1 + 'x')) && git status", 'echo $((1 + "x"))\ngit status', "((n = 1 + 'x'))\ngit status"]) denied(cmd);
    allowed("echo $((1 + 'x'))");
    allowed("echo $((1 + 2)) && git status");
  });

  it("treats env -P as setting PATH (security review)", () => {
    for (const cmd of ["env -P /tmp/x git fetch", "env -P/tmp/x git fetch", "env --path=/tmp/x git fetch"]) denied(cmd);
    allowed("env -u FOO git fetch origin");
  });

  it("reads the options of env the way getopt does, and fails closed on one it does not know (security review)", () => {
    for (const cmd of [
      `env -iC ${OUT} git add f`, // a cluster
      `env -i0C ${OUT} git add f`,
      `env --ch=${OUT} git add f`, // an abbreviation
      `env --c ${OUT} git add f`,
      `env -C ${HOME}/work/other -C ${OUT} git add f`,
      `env -u FOO -C ${OUT} git add f`,
      "env -Z git fetch", // unknown
      "env --bogus git fetch",
      "env --i git fetch", // ambiguous: ignore-environment or ignore-signal
      'env "$OPT" git fetch',
      `env -S 'git -C ${OUT} add f'`,
      `env -iS 'git -C ${OUT} add f'`,
      `env --split-string='GIT_SSH_COMMAND=x git fetch'`,
      `env --sp 'git -C ${OUT} add f'`,
    ]) denied(cmd);
    for (const cmd of ["env -i git fetch origin", "env -u FOO git push origin main", "env -- git fetch origin", "env -0 git fetch", "env FOO=1 git fetch origin", "env -Z ls"]) {
      allowed(cmd);
    }
  });

  it("allows a directory under home, and one that only a sandboxed command uses", () => {
    for (const cmd of [
      `git -C ${HOME}/work/other add f`,
      "git -C ../other commit -m y",
      "git -C ~/work/other rebase main",
      "git -C . fetch",
      `cd ${HOME}/work/other && git add f`,
      `cd ${HOME}/work/other && cd ${HOME}/work/repo && git add f`,
      "cd && git add f",
      `env -C ${HOME}/work/other git add f`,
      `git -C ${OUT} status`,
      `git -C ${OUT} log`,
      `cd ${OUT} && git diff`,
      `cd ${OUT} && ls`,
    ]) allowed(cmd);
  });

  it("sees an editor variable set by a prefix, env, export or an earlier command, for any excluded command", () => {
    for (const cmd of [
      "GIT_SEQUENCE_EDITOR=evil git rebase -i main",
      "env EDITOR=evil git rebase --interactive main",
      "GIT_EDITOR=evil git rebase --int main",
      "export VISUAL=evil; git rebase -i main",
      "VISUAL=evil git rebase -ri main",
      "GIT_EDITOR=evil git commit",
      "EDITOR=vim git merge topic",
      "GIT_EDITOR=evil git tag -a v1",
      'GIT_EDITOR="$E" git commit',
      "declare -x EDITOR=evil && git revert A",
      "env -S 'GIT_EDITOR=evil git commit'",
    ]) denied(cmd);
    for (const cmd of [
      "GIT_EDITOR=true git rebase --continue",
      "GIT_SEQUENCE_EDITOR=: git rebase -i main",
      "EDITOR=false git commit",
      "git rebase -i main",
    ]) allowed(cmd);
  });

  it("sees a variable that changes what git is or runs, set anywhere in the call (security review)", () => {
    for (const cmd of [
      "export GIT_SSH_COMMAND=evil; git fetch",
      "export PATH=/tmp/x:$PATH && git push origin main",
      "readonly GIT_ASKPASS=evil\ngit pull",
      "GIT_SSH_COMMAND=\"$x\" git fetch",
      "GIT_SSH_COMMAND=$x git fetch",
      "env GIT_PROXY_COMMAND=\"$x\" git push",
      "PATH=/tmp/x git fetch",
      "PATH=\"$PWD/bin:$PATH\" git fetch",
      "LD_PRELOAD=/tmp/x.so git commit",
      "DYLD_INSERT_LIBRARIES=/tmp/x.dylib git add f",
      "GIT_DIR=/tmp/x/.git git fetch",
      "GIT_COMMON_DIR=/tmp/x git push",
      "GIT_PAGER=evil git branch",
      "PAGER=evil git tag -l",
      "SSH_ASKPASS=evil git fetch",
      "GIT_CONFIG_GLOBAL=/tmp/x git fetch",
      "GIT_EXTERNAL_DIFF=evil git stash show -p",
      "bash -c 'GIT_SSH_COMMAND=evil git fetch'",
      "env -S 'GIT_SSH_COMMAND=evil git fetch'",
    ]) denied(cmd);
    for (const cmd of ["GIT_AUTHOR_NAME=x git commit -m y", "FOO=bar git push origin main", "PATH=/tmp/x ls", "export FOO=1; git status"]) allowed(cmd);
  });

  it("sees a program or config named before the subcommand or in the environment", () => {
    for (const cmd of [
      "git -c core.sshCommand=evil fetch",
      "git -c alias.x=y push",
      "git --config-env=core.sshCommand=X fetch",
      "git --exec-path=/tmp/x pull",
      "git --git-dir=/tmp/x/.git push",
      "GIT_SSH_COMMAND=evil git fetch",
      "env GIT_PROXY_COMMAND=evil git push origin main",
      "GIT_CONFIG_COUNT=1 git pull",
    ]) denied(cmd);
    allowed("git -c core.pager=cat log");
    allowed("git --no-pager log");
  });

  it("strips wrappers and absolute paths before it matches git", () => {
    for (const cmd of [
      "/usr/bin/git rebase -x evil main",
      "command git fetch --upl=x",
      "env -i git rebase -x evil main",
      "nice -n 5 git rebase -x evil main",
      "timeout 30 git rebase -x evil main",
      "nohup git push --receive-pack=x origin main",
      "time git rebase -x evil main",
    ]) denied(cmd);
  });

  it("looks into every command of a compound line, a nested shell and a substitution", () => {
    for (const cmd of [
      "git status && git rebase -x evil main",
      "git add . ; git push --receive-pack=x origin main",
      "echo $(git rebase -x evil main)",
      "bash -c 'git rebase -x evil main'",
      "sh -lc \"git fetch --upload-pack=x\"",
      "eval 'git rebase -x evil main'",
      "if true; then git rebase -x evil main; fi",
      "git rebase main\ngit rebase -x evil main",
    ]) denied(cmd);
  });

  it("does not read the body of a here-document or a comment as a command", () => {
    allowed("cat <<'EOF'\ngit rebase -x evil main\nEOF");
    allowed("git status # git rebase -x evil main");
  });

  it("stops at -- , whose words are paths", () => {
    allowed("git rebase main -- --exec");
  });

  it("fails closed when it cannot read a command that mentions git", () => {
    for (const cmd of ["git rebase 'x", 'git push "origin', "git push $(echo", "git fetch `x"]) denied(cmd);
    allowed("echo 'unterminated");
  });
});

describe("guard-git-options: merge strategies", () => {
  it("denies a strategy that git runs as git-merge-NAME from the path", () => {
    for (const cmd of [
      "git merge -s evil topic",
      "git merge -sevil topic",
      "git merge --strategy=evil topic",
      "git merge --strategy evil topic",
      "git merge --strat evil topic",
      "git merge --strat=evil topic",
      "git rebase -s evil main",
      "git rebase --strategy=evil main",
      "git pull -s evil",
      "git pull --strategy evil",
      "git cherry-pick --strategy=evil A",
      "git revert --strategy evil A",
      'git merge --strategy="$S" topic',
      "git merge -s topic",
      "git merge -qs evil topic",
    ]) denied(cmd);
  });

  it("allows the built-in strategies and the flags that only look like it", () => {
    for (const cmd of [
      "git merge -s ours topic",
      "git merge --strategy=recursive -X theirs topic",
      "git merge -Xours topic",
      "git pull -s ort",
      "git rebase -s resolve main",
      "git merge --squash topic",
      "git merge --signoff topic",
      "git merge --stat topic",
      "git cherry-pick -s -x A",
      "git cherry-pick -x A",
      "git revert -s A",
      "git commit -s -m x",
    ]) allowed(cmd);
  });
});

describe("guard-git-options: parser edge cases (security review)", () => {
  it("reads NAME+= as an assignment", () => {
    for (const cmd of ["GIT_SSH_COMMAND+=x git fetch", "PATH+=:/tmp/x git fetch", "export GIT_SSH_COMMAND+=x; git fetch", "env GIT_PROXY_COMMAND+=x git push"]) {
      denied(cmd);
    }
  });

  it("reads a here-document tag with its quoting removed, so a command after the body is still seen", () => {
    for (const cmd of [
      "cat <<\\EOF\nhi\nEOF\ngit rebase -x evil main",
      "cat <<E\\OF\nhi\nEOF\ngit rebase -x evil main",
      'cat <<"E"OF\nhi\nEOF\ngit rebase -x evil main',
      "cat <<'EOF'\nhi\nEOF\ngit rebase -x evil main",
      "cat <<-EOF\n\thi\n\tEOF\ngit rebase -x evil main",
      "cat <<$'EOF'\nhi\nEOF\ngit rebase -x evil main",
      "cat <<A <<B\none\nA\ntwo\nB\ngit rebase -x evil main",
    ]) denied(cmd);
  });

  it("runs a substitution in an unquoted here-document body, and none in a quoted one", () => {
    denied("cat <<EOF\n$(git rebase -x evil main)\nEOF");
    denied("cat <<EOF\nhello `git rebase -x evil main`\nEOF");
    allowed("cat <<'EOF'\n$(git rebase -x evil main)\nEOF");
    allowed("cat <<\\EOF\n$(git rebase -x evil main)\nEOF");
  });

  it("denies a here-document that never closes, because it cannot tell what follows", () => {
    denied("cat <<EOF\nhi\ngit rebase -x evil main");
    allowed("cat <<EOF\nhi\nno closing line");
  });

  it("allows an ordinary commit message in a here-document, with quotes and parentheses in it", () => {
    allowed("git commit -s -m \"$(cat <<'EOF'\nfix: don't break it (really)\n\nIt's \"fine\" now.\nEOF\n)\"");
    allowed("git tag -a v1 -m \"$(cat <<'EOF'\nfix: x\nEOF\n)\" && git status");
  });

  it("denies a variable that makes git read another config, write another file or trace somewhere", () => {
    for (const cmd of [
      "HOME=/tmp/x git fetch",
      "XDG_CONFIG_HOME=/tmp/x git push",
      "GIT_TRACE=/tmp/x git fetch",
      "GIT_TRACE2_EVENT=/tmp/x git fetch",
      "GIT_INDEX_FILE=/tmp/x git add f",
      "GIT_WORK_TREE=/tmp/x git add f",
      "GIT_OBJECT_DIRECTORY=/tmp/x git add f",
    ]) denied(cmd);
  });

  it("skips the options of a wrapper, and fails closed on one it does not know", () => {
    for (const cmd of [
      "command -p git fetch --upl=x",
      "command -p git rebase -x evil main",
      "exec -a x git rebase -x evil main",
      "exec -c git rebase -x evil main",
      "nohup -- git rebase -x evil main",
      "time -p git rebase -x evil main",
      "time -p git fetch origin", // an option in front of git that it cannot place: fail closed
    ]) denied(cmd);
    allowed("command -p git fetch origin");
    allowed("command -v git");
  });

  it("does not trust an option that takes its value only sometimes", () => {
    for (const cmd of ["git pull -j $X", "git fetch --jobs $X origin", "git fetch -j $X origin"]) denied(cmd);
    allowed("git fetch -j 4 origin");
  });
});

// M3L-268: the exclusion `git commit *` matches the whole call, so a chained commit or push runs sandboxed and fails.
describe("guard-git-options: git commit and git push run as a call of their own", () => {
  const reason = (cmd) => evaluate(cmd, WHERE).deny ?? "";

  it("denies a commit or push chained with &&, ||, ;, |, & or a new line, with the fix in the reason", () => {
    for (const cmd of [
      "git add . && git commit -s -m x",
      "git commit -s -m x && git push",
      "cd /root/app && git commit -s -m x",
      "git commit -s -m x; git status",
      "git push -u origin main 2>&1 | tail -5",
      "git commit -s -m x || true",
      "git push & wait",
      "git status\ngit commit -s -m x",
      "(cd sub && git push)",
      "git -C sub commit -s -m x && git log -1",
      "/usr/bin/git push origin main | cat",
      "env -C ../repo git commit -s -m x; echo done",
    ]) denied(cmd);
    assert.match(reason("git add . && git commit -s -m x"), /git commit is chained .* Run each command as its own Bash call/);
    assert.match(reason("git push 2>&1 | tail"), /^git push is chained/);
  });

  it("allows a plain call, a message built in a substitution or here-document, and chains of other git commands", () => {
    for (const cmd of [
      "git commit -s -m x",
      "git push -u origin claude/x",
      "git commit -s -m \"$(cat <<'EOF'\nfix: x\n\nBody.\nEOF\n)\"",
      "git commit -s -F - <<'EOF'\nfix: x\nEOF",
      "git commit -s -m \"$(printf 'a\\nb'; echo c)\"",
      "git push origin main 2>&1",
      "git push &",
      "git status && git log -1 && git diff",
      "git add a b && git status",
      "echo git commit && ls",
      "git log --grep commit | head",
    ]) allowed(cmd);
  });

  it("judges the options first, so a dangerous option keeps its own reason", () => {
    assert.match(reason("git push --receive-pack=evil && echo"), /receive-pack|helper|program/);
  });
});

describe("guard-git-options: scope", () => {
  it("lists exactly the git commands that sandbox.excludedCommands excludes", () => {
    // An entry names a subcommand (`git push *`) or one of its own subcommands (`git worktree remove *`):
    // the hook judges at the subcommand level, so `worktree` counts once.
    const excluded = new Set(settings.sandbox.excludedCommands.filter((c) => c.startsWith("git ")).map((c) => c.split(" ")[1]));
    assert.deepEqual([...EXCLUDED_SUBCOMMANDS].sort(), [...excluded].sort());
  });

  it("guards git worktree add, remove and prune like the other excluded commands (M3L-166, M3L-266)", () => {
    // A sandboxed `git worktree remove` deletes the files and then fails on `.git/worktrees`, so it is excluded.
    // A sandboxed `add` cannot write there at all, so it is excluded too.
    for (const cmd of ["git worktree add ../x -b y origin/main", "git worktree remove .claude/worktrees/x", "git worktree prune"]) allowed(cmd);
    for (const cmd of ["git -c core.hooksPath=/tmp/h worktree add ../x", "GIT_DIR=/tmp/g git worktree add ../x", "git -c core.hooksPath=/tmp/h worktree remove x", "GIT_DIR=/tmp/g git worktree remove x", "PATH=/tmp/bin git worktree prune"]) {
      denied(cmd);
    }
  });

  it("keeps the other git worktree actions sandboxed, since nothing needs them outside it", () => {
    for (const sub of ["move", "lock", "unlock", "repair"]) {
      assert.ok(!settings.sandbox.excludedCommands.some((c) => c.startsWith(`git worktree ${sub}`)), `git worktree ${sub} must stay sandboxed`);
    }
    assert.ok(!settings.sandbox.excludedCommands.includes("git worktree *"));
  });

  it("leaves a command that is sandboxed anyway to the permission rules", () => {
    for (const cmd of ["git log --exec x", "git diff --upload-pack=x", "git clone --upload-pack=x u", "git config sequence.editor x", "ls --exec"]) {
      allowed(cmd);
    }
  });
});

function runScript(file, payload) {
  return spawnSync(process.execPath, [file], { input: payload, encoding: "utf8" });
}

describe("guard-git-options: the hook as Claude Code runs it", () => {
  const source = path.join(root, "blueprint/claude/hooks/guard-git-options.mjs");
  const payload = (command) => JSON.stringify({ tool_name: "Bash", tool_input: { command } });
  const decision = (out) => (out.stdout ? JSON.parse(out.stdout).hookSpecificOutput : null);

  it("prints a deny decision and exits 0 for a refused command, and prints nothing otherwise", () => {
    const bad = runScript(source, payload("git rebase -qxevil main"));
    assert.equal(bad.status, 0);
    assert.equal(decision(bad).permissionDecision, "deny");
    assert.equal(decision(bad).hookEventName, "PreToolUse");
    assert.match(decision(bad).permissionDecisionReason, /^monte3l managed policy: /);
    const good = runScript(source, payload("git rebase main"));
    assert.equal(good.status, 0);
    assert.equal(good.stdout, "");
  });

  it("refuses a payload it cannot read, and ignores one with no command", () => {
    assert.equal(decision(runScript(source, "{not json")).permissionDecision, "deny");
    assert.equal(runScript(source, JSON.stringify({ tool_name: "Bash", tool_input: {} })).stdout, "");
  });

  it("does the same through the command embedded in managed-settings.json", () => {
    const entry = settings.hooks?.PreToolUse?.find((e) => e.matcher === "Bash")?.hooks?.[0];
    assert.ok(entry, "managed-settings.json should carry the generated hook");
    assert.equal(entry.onFailure, "block");
    const code = /^node --input-type=module -e "(.*)"$/s.exec(entry.command)?.[1];
    assert.ok(code, "the command should be node --input-type=module -e \"...\"");
    const run = (command) =>
      spawnSync(process.execPath, ["--input-type=module", "-e", code], { input: payload(command), encoding: "utf8" });
    assert.equal(decision(run("git fetch --upl=evil origin")).permissionDecision, "deny");
    assert.equal(run("git fetch origin").stdout, "");
  });
});
