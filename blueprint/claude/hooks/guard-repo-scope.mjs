#!/usr/bin/env node
/**
 * Managed PreToolUse hook (Bash, Write, Edit, NotebookEdit, and the device tools of a folder-access
 * thread): keeps file writes and git writes inside a monte3l repository, never in the folder that holds
 * the clones (tracker: M3LI-13).
 *
 * A session started in the parent folder (`~/workspaces/monte3l`, or `/workspace` in a cloud thread)
 * runs that folder's harness and none of a repository's guards, and its sandbox may write to every
 * repository below it. This hook refuses only what it can judge from the call itself:
 *
 *   - Write, Edit, NotebookEdit: the target path. Refused when it lies under a workspace root
 *     (`~/workspaces/monte3l`, `/workspace`, `/root`) and not inside a work tree whose origin is a
 *     monte3l repository. Anything outside those roots, or on the allow-list, passes.
 *   - Bash: the git subcommands that write (`EXCLUDED_SUBCOMMANDS`) and the file redirections it can
 *     read, judged from the directory the command runs in after an in-call `cd`, `pushd`, `git -C` or
 *     `env -C`, falling back to the payload's `cwd`. Every other command passes: the sandbox limits where
 *     it writes. Clone setup (`mkdir -p DIR && git clone URL DIR`) passes because neither is a git write.
 *   - mcp__remote-devices__device_bash: a git write subcommand anywhere in the command text, and a shell
 *     write (a redirection, `tee`, `sed -i`, `perl -i`, `rm`, `mv`, `cp`, `touch`, `dd of=`, `find -delete`,
 *     ...) to a path under `workspaces/monte3l`, or under the folder-access mount of an org repository
 *     folder (`$HOME/mnt/...`, `~/mnt/...`, `/sessions/ID/mnt/...`, see `MOUNT_REPO_RE`), the same
 *     paths device_commit_files may not write (tracker: M3L-265). The hook runs in the cloud container,
 *     not on the device, so it judges the text only: a relative path counts only after a `cd` in the
 *     same call, a mount written with the device's literal home folder (`/Users/me/mnt/...`) is not
 *     seen, and neither is a write made by a program (`python -c`, `node -e`, a script). Untested
 *     against a live thread.
 *   - mcp__remote-devices__device_commit_files: a `devicePath` under `~/workspaces/monte3l` or such a
 *     mount. Untested.
 *
 * One thread, one repository (tracker: M3L-335): when the session started inside a repository under a
 * root (`CLAUDE_PROJECT_DIR`, which stays put after a `cd` or a worktree), a write or git write in any
 * other repository is refused too. The same git directory (a linked worktree) or the same origin (another
 * clone) counts as the session's own. A session that started in no repository (a cloud thread in
 * `/workspace`, the folder that holds the clones) keeps the rule above: any monte3l repository passes.
 * Reads are never judged, and the device tools are judged as before.
 *
 * Allow-list: `/mnt/project-files`, `/tmp` and `$TMPDIR` (scratchpad, downloads, fixtures),
 * `~/.claude`, and the package caches (`~/.cache`, `~/.npm`, the pnpm store, corepack, `~/Library/Caches`).
 *
 * A repository is found without running git: walk up to `.git`, follow a `.git` file through `gitdir:`
 * and then `commondir`, and read the origin URL from the config as text. A work tree with no origin
 * (a repository made but not yet pushed) passes; one with a foreign origin under a root does not.
 *
 * Unlike guard-git-options it fails open: any internal error, an unreadable payload or `.git`, lets the
 * call through. A fail-closed bug would block every write in every session until a revert reaches them.
 *
 * It ships inline beside guard-git-options, whose shell parser it uses: `bin/managed-hook.mjs --write`
 * embeds both. Keep it self-contained (only `node:` imports and that library) and edit it here.
 */
import { lstatSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** The shell parser of guard-git-options: given by the inline command, or imported beside this file. */
async function library() {
  if (globalThis.monte3lLibrary?.gitOptions) return globalThis.monte3lLibrary.gitOptions;
  return import(new URL("./guard-git-options.mjs", import.meta.url).href);
}

let lib = null;
try {
  lib = await library();
} catch {
  lib = null; // fail open: without the parser the Bash and device_bash checks pass everything
}

const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh"]);
const MAX_DEPTH = 8;
const DEVICE_BASH = "mcp__remote-devices__device_bash";
const DEVICE_COMMIT = "mcp__remote-devices__device_commit_files";
const FILE_TOOLS = { Write: "file_path", Edit: "file_path", NotebookEdit: "notebook_path" };

/** An origin of a monte3l repository: github.com over https or ssh, or the git proxy of a cloud session. */
export function isMonte3lOrigin(url) {
  return (
    /github\.com[:/]+monte3l\/[^/\s]+/i.test(url) ||
    /^https?:\/\/(?:[^@/]*@)?(?:127\.0\.0\.1|localhost)(?::\d+)?\/git\/monte3l\/[^/\s]+/i.test(url)
  );
}

/** The `url` of `[remote "origin"]` in a git config text, or null. */
export function originUrl(configText) {
  let inOrigin = false;
  for (const raw of configText.split(/\r?\n/)) {
    const line = raw.replace(/^\s+/, "");
    if (line.startsWith("[")) {
      inOrigin = /^\[\s*remote\s+"origin"\s*\]/i.test(line);
      continue;
    }
    const m = inOrigin && /^url\s*=\s*(.*?)\s*$/i.exec(line);
    if (m) return m[1].replace(/^"(.*)"$/, "$1");
  }
  return null;
}

function within(p, dir) {
  return p === dir || p.startsWith(dir.endsWith(path.sep) ? dir : dir + path.sep);
}

function real(p) {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
}

/** The path with the symlinks of its longest existing prefix resolved, and the rest appended as written. */
function realOfNearest(p) {
  let head = p;
  const tail = [];
  for (;;) {
    try {
      return path.join(realpathSync(head), ...tail);
    } catch {
      const parent = path.dirname(head);
      if (parent === head) return p;
      tail.unshift(path.basename(head));
      head = parent;
    }
  }
}

/**
 * The places this hook knows about, for one call. `roots` and `allow` replace the defaults (tests).
 * `project` is the folder the session started in (`CLAUDE_PROJECT_DIR` when not given; an empty string
 * means none): its repository is the session's own, see `sessionRepo`.
 */
export function context({ cwd, home, tmp, roots: rootList, allow: allowList, project } = {}) {
  const h = home || process.env.HOME || homedir();
  const allow = allowList ?? [
    "/mnt/project-files",
    "/tmp",
    "/private/tmp",
    tmp || process.env.TMPDIR || tmpdir(),
    path.join(h, ".claude"),
    path.join(h, ".cache"),
    path.join(h, ".npm"),
    path.join(h, ".pnpm-store"),
    path.join(h, ".local", "share", "pnpm"),
    path.join(h, "Library", "pnpm"),
    path.join(h, "Library", "Caches"),
  ];
  const roots = rootList ?? [path.join(h, "workspaces", "monte3l"), "/workspace", "/root"];
  const both = (list) => [...new Set(list.flatMap((p) => [path.resolve(p), real(path.resolve(p))]))];
  const ctx = { cwd: cwd || process.cwd(), home: h, allow: both(allow), roots: both(roots) };
  ctx.session = sessionRepo(project === undefined ? process.env.CLAUDE_PROJECT_DIR : project, ctx);
  return ctx;
}

/** `owner/name` of a git URL, lower case and without `.git`, so https, ssh and the cloud proxy compare equal. */
export function repoKey(url) {
  const m = /([^/:\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(url ?? "");
  return m ? `${m[1]}/${m[2]}`.toLowerCase() : null;
}

/**
 * The repository the session started in (tracker: M3L-335): `{ dir, config, key }`, or null when the folder
 * is not given or lies in no repository under a root (a cloud thread in `/workspace`, the folder that holds
 * the clones, the scratchpad). Then any monte3l repository passes, as before. `CLAUDE_PROJECT_DIR` stays at
 * the folder the session started in after a `cd` or `EnterWorktree`, unlike the hook input's `cwd`.
 */
export function sessionRepo(project, ctx) {
  if (typeof project !== "string" || project === "") return null;
  const dir = realOfNearest(path.resolve(project));
  const root = ctx.roots.find((r) => within(dir, r) && dir !== r);
  if (!root) return null;
  try {
    const config = findConfig(dir, root);
    if (!config) return null;
    return { dir, config: real(config), key: repoKey(originUrl(readFileSync(config, "utf8")) ?? "") };
  } catch {
    return null; // an unreadable .git where the session started drops only this rule, not the whole hook
  }
}

/**
 * The git config of the work tree that holds `dir`, walking up to (not into) `stop`: its path, or null
 * when there is no `.git` on the way. A `.git` file is followed through `gitdir:` and `commondir`. Throws
 * when a `.git` is there but cannot be read, so the caller fails open.
 */
export function findConfig(dir, stop) {
  for (let d = dir; within(d, stop) && d !== stop; d = path.dirname(d)) {
    const dotgit = path.join(d, ".git");
    let st;
    try {
      st = lstatSync(dotgit);
    } catch (error) {
      if (error.code === "ENOENT" || error.code === "ENOTDIR") continue;
      throw error;
    }
    if (st.isSymbolicLink()) st = statSync(dotgit);
    if (st.isDirectory()) return path.join(dotgit, "config");
    const m = /^gitdir:\s*(.+?)\s*$/m.exec(readFileSync(dotgit, "utf8"));
    if (!m) throw new Error(`${dotgit} has no gitdir line`);
    const gitdir = path.resolve(d, m[1]);
    let common = gitdir;
    try {
      common = path.resolve(gitdir, readFileSync(path.join(gitdir, "commondir"), "utf8").trim());
    } catch (error) {
      if (error.code !== "ENOENT") throw error; // a submodule's gitdir holds its own config
    }
    return path.join(common, "config");
  }
  return null;
}

/**
 * Judge a path that a call writes (`isDir`: the directory a git command runs in). Returns a reason to
 * refuse it, or null. Throws on a `.git` it cannot read (the caller fails open).
 */
export function judgePath(target, ctx, isDir = false) {
  if (typeof target !== "string" || target === "") return null;
  const written = target === "~" || target.startsWith("~/") ? ctx.home + target.slice(1) : target;
  if (written.startsWith("~")) return null; // ~user: cannot be judged here
  const abs = path.resolve(ctx.cwd, written);
  const resolved = realOfNearest(abs);
  // judged on the resolved path only: a link on the allow-list (`/tmp/x -> ~/workspaces/monte3l`) must not pass
  if (ctx.allow.some((a) => within(resolved, a))) return null;
  const root = ctx.roots.find((r) => within(resolved, r));
  if (!root) return null;
  const what = isDir ? "a git command in" : "a write to";
  if (resolved === root) return `${what} ${target}, the folder that holds the clones and not a repository: cd into the repository first`;
  const config = findConfig(isDir ? resolved : path.dirname(resolved), root);
  if (!config) return `${what} ${target}, which is under ${root} but in no repository: work inside a monte3l repository (cd into its clone first)`;
  const origin = originUrl(readFileSync(config, "utf8"));
  if (origin !== null && !isMonte3lOrigin(origin)) return `${what} ${target}, which is in a repository whose origin is not a monte3l repository`;
  const own = ctx.session;
  // the session's own repository: the same git directory (a linked worktree shares it) or the same origin (another clone)
  if (!own || real(config) === own.config || (own.key !== null && repoKey(origin) === own.key)) return null;
  return `${what} ${target}, which is in ${repoKey(origin) ?? "another repository"}, not in the repository this session started in (${own.key ?? own.dir}): one thread works in one repository, so do this from a thread started in that one`;
}

/** The redirection targets in a command's words: `>f`, `> f`, `2>>f`, `&>f`, `>|f`. Descriptors and /dev are skipped. */
export function redirections(words) {
  const out = [];
  for (let k = 0; k < words.length; k++) {
    const w = words[k];
    if (w.dynamic && !/^(?:\d*|&)>/.test(w.prefix)) continue;
    const m = /^(?:\d*|&)>>?\|?(.*)$/s.exec(w.dynamic ? w.prefix : w.value);
    if (!m) continue;
    let target = m[1];
    let dynamic = w.dynamic;
    if (target === "" && !w.dynamic) {
      const next = words[++k];
      if (!next) break;
      target = next.value;
      dynamic = next.dynamic;
    }
    if (dynamic || target === "" || target.startsWith("&") || target.startsWith("/dev/")) continue;
    out.push(target);
  }
  return out;
}

/** The directory an excluded git command runs in, and its subcommand: `{ dir, sub }`, `dir` null when unknown. */
function gitTarget(args, dir) {
  let d = dir;
  for (let j = 0; j < args.length; j++) {
    const w = args[j];
    if (w.dynamic) return { dir: d, sub: null };
    const v = w.value;
    if (v === "-C") {
      const t = args[++j];
      d = !t || t.dynamic || d === null ? null : path.resolve(d, t.value);
    } else if (v === "-c") j++;
    else if (v.startsWith("--")) {
      if (["--git-dir", "--work-tree", "--namespace", "--config-env", "--super-prefix", "--attr-source"].includes(v)) j++;
    } else if (!v.startsWith("-")) return { dir: d, sub: v };
  }
  return { dir: d, sub: null };
}

function tilde(v, ctx) {
  return v === "~" || v.startsWith("~/") ? ctx.home + v.slice(1) : v;
}

/**
 * Judge a Bash command run from `cwd`. Returns a reason, or null. The directory follows each `cd` and
 * `pushd` in order; one the hook cannot see (an expansion, `cd -`, `popd`) stops the judging of git
 * commands until the next absolute `cd`.
 */
export function evaluateBash(command, ctx, state = { dir: ctx.cwd }, depth = 0) {
  if (!lib || depth > MAX_DEPTH) return null;
  for (const words of lib.parse(command)) {
    const { dirs, i, script } = lib.leading(words);
    let dir = state.dir;
    for (const d of dirs) dir = d.value === null || dir === null ? null : path.resolve(dir, tilde(d.value, ctx));
    if (dir !== null) {
      for (const target of redirections(words)) {
        const problem = judgePath(target, { ...ctx, cwd: dir });
        if (problem) return problem;
      }
    }
    if (script !== null) {
      const problem = evaluateBash(script, ctx, { dir }, depth + 1);
      if (problem) return problem;
      continue;
    }
    const head = words[i];
    if (!head || head.dynamic) continue;
    const name = head.value.split("/").pop();
    const rest = words.slice(i + 1);
    if (name === "cd" || name === "pushd") {
      const t = rest.find((w) => w.dynamic || !w.value.startsWith("-") || w.value === "-");
      if (!t) state.dir = name === "cd" ? ctx.home : null;
      else state.dir = t.dynamic || t.value === "-" ? null : state.dir === null && !path.isAbsolute(tilde(t.value, ctx)) ? null : path.resolve(state.dir ?? "/", tilde(t.value, ctx));
    } else if (name === "popd") state.dir = null;
    else if (name === "git") {
      const { dir: gitDir, sub } = gitTarget(rest, dir);
      if (sub && gitDir !== null && lib.EXCLUDED_SUBCOMMANDS.includes(sub)) {
        const problem = judgePath(gitDir, ctx, true);
        if (problem) return `git ${sub}: ${problem}`;
      }
    } else if (SHELLS.has(name)) {
      const flag = rest.findIndex((w) => /^-[A-Za-z]*c[A-Za-z]*$/.test(w.value));
      if (flag >= 0 && rest[flag + 1] && !rest[flag + 1].dynamic) {
        const problem = evaluateBash(rest[flag + 1].value, ctx, { dir }, depth + 1);
        if (problem) return problem;
      }
    } else if (name === "eval") {
      const problem = evaluateBash(rest.map((w) => w.value).join(" "), ctx, state, depth + 1);
      if (problem) return problem;
    }
  }
  return null;
}

const DEVICE_REASON = "a repository on the device is edited only from a thread started in it";

// A folder-access thread also reaches a connected folder through its mount on the device: `$HOME/mnt/F`,
// `~/mnt/F` or `/sessions/ID/mnt/F` (tracker: M3L-265). A path counts when F is `.github`, or when a
// folder named `monte3l` or `m3l-*` (the org's repositories and the folder that holds them) is F or lies
// at any depth below it, so a repository inside a connected parent folder is covered too. `.github` counts
// only as F itself: deeper it is also any other project's own `.github` folder. Another connected folder,
// the session's `outputs` and `/tmp` stay writable, because folder access exists to reorganize files
// outside a repository. Text cannot tell a file from a folder, so a file named like an org repository
// (`~/mnt/Documents/m3l-notes.txt`) is refused too.
const MOUNT_REPO_RE = /^(?:~|\$HOME|\$\{HOME\}|\/sessions\/[^/]+)\/mnt\/(?:\.github(?:\/|$)|(?:[^/]+\/)*(?:monte3l|m3l-[A-Za-z0-9._-]+)(?:\/|$))/;

/** A device path, as text, that lies under `workspaces/monte3l` or a mount of an org repository folder. */
export function isDeviceRepoPath(text) {
  if (typeof text !== "string") return false;
  const p = path.posix.normalize(text);
  return /(?:^|\/)workspaces\/monte3l(?:\/|$)/.test(p) || MOUNT_REPO_RE.test(p);
}

// Device commands that write the files they name. `all`: every operand. `last`: the last operand, or
// the value of `-t`/`--target-directory` (cp and its kin copy from the rest, which is only a read).
const DEVICE_WRITERS = {
  all: new Set(["rm", "rmdir", "unlink", "shred", "touch", "mkdir", "truncate", "tee", "mv", "chmod", "chown", "chgrp"]),
  last: new Set(["cp", "ln", "install", "rsync", "scp"]),
};
// Short options of those commands that take the next word as their value, so that word is no operand.
const DEVICE_VALUE_FLAGS = { truncate: ["-s", "-r"], install: ["-m", "-o", "-g", "-S"], rsync: ["-e"], scp: ["-i", "-P", "-o", "-F", "-c", "-l"] };

/** The operands of a command: words that are not options, everything after `--`. Values of `valueFlags` are skipped. */
function operands(rest, valueFlags = []) {
  const out = [];
  for (let k = 0; k < rest.length; k++) {
    const v = rest[k].value;
    if (v === "--") return out.concat(rest.slice(k + 1).map((w) => w.value));
    if (valueFlags.includes(v)) k++;
    else if (!v.startsWith("-") || v === "-") out.push(v);
  }
  return out;
}

/** The files a sed or perl call edits in place (`-i`, `-i.bak`, `--in-place`, `-pi`), or none. */
function inPlaceTargets(name, rest) {
  const inPlace = rest.some((w) => /^-[A-Za-z]*i/.test(w.value) || w.value.startsWith("--in-place"));
  if (!inPlace) return [];
  const out = [];
  let script = name === "sed"; // sed's first operand is its script unless -e or -f gave one
  for (let k = 0; k < rest.length; k++) {
    const v = rest[k].value;
    if (v === "--") {
      out.push(...rest.slice(k + 1).map((w) => w.value));
      break;
    }
    if (v.startsWith("-")) {
      // a value in the next word: sed -e/-f/-l, perl -e/-E/-M/-I, also at the end of a cluster (`-pie`)
      const takes = name === "sed" ? /^-[A-Za-z]*[efl]$|^--(?:expression|file|line-length)$/ : /^-[A-Za-z]*[eE]$|^-[MI]$/;
      if (takes.test(v)) {
        k++;
        if (name === "sed" && /[ef]$|^--(?:expression|file)$/.test(v)) script = false;
        if (name === "perl") script = false;
      } else if (name === "sed" && /^-[A-Za-z]*[ef].|^--(?:expression|file)=/.test(v)) script = false;
      continue;
    }
    if (script) script = false;
    else out.push(v);
  }
  return out;
}

/** The paths one device command writes, as written (relative ones still relative). */
export function deviceWriteTargets(words, i) {
  const out = [];
  for (let k = 0; k < words.length; k++) {
    const m = /^(?:\d*|&)>>?\|?(.*)$/s.exec(words[k].value);
    if (!m) continue;
    const target = m[1] === "" ? words[++k]?.value : m[1];
    if (target && !target.startsWith("&") && !target.startsWith("/dev/")) out.push(target);
  }
  const head = words[i];
  if (!head || head.dynamic) return out;
  const name = head.value.split("/").pop();
  // the arguments without the redirections, and without the target word of a bare `>`
  const rest = [];
  for (let k = i + 1; k < words.length; k++) {
    const m = /^(?:\d*|&)>>?\|?(.*)$/s.exec(words[k].value);
    if (!m) rest.push(words[k]);
    else if (m[1] === "") k++;
  }
  if (DEVICE_WRITERS.all.has(name)) out.push(...operands(rest, DEVICE_VALUE_FLAGS[name]));
  else if (DEVICE_WRITERS.last.has(name)) {
    const t = rest.findIndex((w) => w.value === "-t" || w.value === "--target-directory");
    const eq = rest.find((w) => w.value.startsWith("--target-directory="));
    if (t >= 0 && rest[t + 1]) out.push(rest[t + 1].value);
    else if (eq) out.push(eq.value.slice("--target-directory=".length));
    else {
      const ops = operands(rest, DEVICE_VALUE_FLAGS[name]);
      if (ops.length > 1) out.push(ops[ops.length - 1]);
    }
  } else if (name === "sed" || name === "perl") out.push(...inPlaceTargets(name, rest));
  else if (name === "dd") out.push(...rest.filter((w) => w.value.startsWith("of=")).map((w) => w.value.slice(3)));
  else if (name === "curl" || name === "wget") {
    const flags = name === "curl" ? ["-o", "--output"] : ["-O", "--output-document"];
    for (let k = 0; k < rest.length; k++) {
      if (flags.includes(rest[k].value) && rest[k + 1]) out.push(rest[k + 1].value);
      else if (rest[k].value.startsWith(`${flags[1]}=`)) out.push(rest[k].value.slice(flags[1].length + 1));
    }
  }
  return out;
}

/** A device path as text: `dir` joined in front of a relative one, null when that directory is unknown. */
function deviceResolve(target, dir) {
  if (target.startsWith("/") || target.startsWith("~") || target.startsWith("$")) return target;
  return dir === null ? null : path.posix.join(dir, target);
}

/**
 * A git write subcommand anywhere in a device_bash command, or a shell write to a path under
 * `workspaces/monte3l` or an org repository mount (a redirection, `tee`, `sed -i`, `rm`, `mv`, `cp` and the rest of
 * `DEVICE_WRITERS`), or null. Text only: the device is elsewhere, so a path is judged by how it is
 * written, and a relative one only after a `cd` in the same call. An expansion stays in the text
 * (`$HOME/workspaces/monte3l/app/x` is still seen).
 */
export function evaluateDeviceBash(command, state = { dir: null }, depth = 0) {
  if (!lib || depth > MAX_DEPTH) return null;
  let commands;
  try {
    commands = lib.parse(command);
  } catch {
    const sub = lib.EXCLUDED_SUBCOMMANDS.find((s) => new RegExp(`\\bgit\\b[^\\n;&|]*\\s${s}(?:\\s|$)`).test(command));
    if (sub) return `git ${sub} through folder access: ${DEVICE_REASON}`;
    const writes = /(?:>|\b(?:rm|rmdir|unlink|shred|touch|mkdir|truncate|tee|mv|cp|ln|install|rsync|dd|chmod|chown)\b|\bsed\b[^\n;&|]*\s-[A-Za-z]*i|\bperl\b[^\n;&|]*\s-[A-Za-z]*i)/;
    // Text only, so a `..` in the path is not resolved here, unlike in a command it can read.
    const names = /(?:^|[\s/"'=])workspaces\/monte3l(?:[/\s"']|$)|(?:^|[\s"'=<>|&;(])(?:~|\$HOME|\$\{HOME\}|\/sessions\/[^/\s]+)\/mnt\/(?:\.github|(?:[^/\s"'<>|&;(]+\/)*(?:monte3l|m3l-[A-Za-z0-9._-]+))(?:[/\s"']|$)/;
    return writes.test(command) && names.test(command)
      ? `a write under workspaces/monte3l or an org repository mount through folder access, in a command the hook cannot read: ${DEVICE_REASON}`
      : null;
  }
  for (const words of commands) {
    const { dirs, i, script } = lib.leading(words);
    let dir = state.dir;
    for (const d of dirs) dir = d.value === null ? null : deviceResolve(d.value, dir);
    for (const target of deviceWriteTargets(words, i)) {
      const where = deviceResolve(target, dir);
      if (where !== null && isDeviceRepoPath(where)) return `a write to ${target} through folder access: ${DEVICE_REASON}`;
    }
    if (script !== null) {
      const problem = evaluateDeviceBash(script, { dir }, depth + 1);
      if (problem) return problem;
      continue;
    }
    const head = words[i];
    if (!head || head.dynamic) continue;
    const name = head.value.split("/").pop();
    const rest = words.slice(i + 1);
    if (name === "cd" || name === "pushd") {
      const t = rest.find((w) => !w.value.startsWith("-") || w.value === "-");
      if (!t) state.dir = name === "cd" ? "~" : null;
      else state.dir = t.value === "-" ? null : deviceResolve(t.value, state.dir);
    } else if (name === "popd") state.dir = null;
    else if (name === "git") {
      const { sub } = gitTarget(rest, "/");
      if (sub && lib.EXCLUDED_SUBCOMMANDS.includes(sub)) return `git ${sub} through folder access: ${DEVICE_REASON}`;
    } else if (SHELLS.has(name) || name === "eval") {
      const flag = rest.findIndex((w) => /^-[A-Za-z]*c[A-Za-z]*$/.test(w.value));
      const inner = name === "eval" ? rest.map((w) => w.value).join(" ") : flag >= 0 ? rest[flag + 1]?.value : null;
      const problem = inner ? evaluateDeviceBash(inner, name === "eval" ? state : { dir }, depth + 1) : null;
      if (problem) return problem;
    } else if (name === "xargs" || name === "find") {
      // xargs rm, find -exec rm / -delete: the operands come from elsewhere, so judge the paths named
      const runs = name === "find" ? rest.some((w) => ["-delete", "-exec", "-execdir", "-ok", "-okdir"].includes(w.value)) : rest.some((w) => DEVICE_WRITERS.all.has(w.value) || DEVICE_WRITERS.last.has(w.value) || w.value === "sed");
      const hit = runs && rest.map((w) => deviceResolve(w.value, dir)).find((p) => p !== null && isDeviceRepoPath(p));
      if (hit) return `a ${name} that writes under ${hit} through folder access: ${DEVICE_REASON}`;
    }
  }
  return null;
}

/** Every string under a `devicePath` key, at any depth of the tool input. */
function devicePaths(value, out = []) {
  if (Array.isArray(value)) for (const v of value) devicePaths(v, out);
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (k === "devicePath" && typeof v === "string") out.push(v);
      else devicePaths(v, out);
    }
  }
  return out;
}

/** A devicePath under ~/workspaces/monte3l or an org repository mount on the device, judged as text, or null. */
export function evaluateDeviceCommit(input) {
  const hit = devicePaths(input).find((p) => isDeviceRepoPath(p));
  return hit ? `a device write to ${hit}: a repository on the device is edited only from a thread started in it` : null;
}

/**
 * Judge one hook payload. Returns a reason to refuse the call, or null. Never throws: an internal error
 * lets the call through.
 */
export function decide(payload, where = {}) {
  try {
    const tool = payload?.tool_name;
    const input = payload?.tool_input ?? {};
    const ctx = context({ cwd: typeof payload?.cwd === "string" ? payload.cwd : undefined, ...where });
    if (tool in FILE_TOOLS) return judgePath(input[FILE_TOOLS[tool]], ctx);
    if (tool === "Bash") return typeof input.command === "string" ? evaluateBash(input.command, ctx) : null;
    if (tool === DEVICE_BASH) return typeof input.command === "string" ? evaluateDeviceBash(input.command) : null;
    if (tool === DEVICE_COMMIT) return evaluateDeviceCommit(input);
    return null;
  } catch {
    return null;
  }
}

function main() {
  let raw = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => (raw += chunk));
  process.stdin.on("end", () => {
    let payload;
    try {
      payload = JSON.parse(raw);
    } catch {
      return; // fail open
    }
    const reason = decide(payload);
    if (!reason) return;
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: `monte3l managed policy: ${reason}`,
        },
      }),
    );
  });
}

// Run when started as a script, or inline (`node -e`, where argv[1] is not set); not when imported.
const isEntry = (() => {
  if (!process.argv[1]) return true;
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
})();
if (isEntry) main();
