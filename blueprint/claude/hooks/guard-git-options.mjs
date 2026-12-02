#!/usr/bin/env node
/**
 * Managed PreToolUse hook (Bash): refuses the options that make an excluded git
 * command run a program of the caller's choosing.
 *
 * The sandbox excludes the git commands that write `.git` (managed-settings.json,
 * `sandbox.excludedCommands`), so they run outside it. A permission rule matches
 * command text and a text match is never complete: git takes any unambiguous
 * prefix of a long option (`--ex`), a short flag may sit in a cluster (`-qxevil`),
 * and quotes, escapes and expansions change the text but not the argument git
 * receives. This hook splits the command into words the way a shell does, removes
 * the quoting, and judges the arguments.
 *
 * It ships inline: `bin/managed-hook.mjs --write` embeds this file in
 * `blueprint/claude/managed-settings.json` as a base64 data URL, because server
 * managed settings are JSON and cannot deliver a file. Keep it self-contained
 * (only `node:` imports) and edit it here, never in the settings file.
 *
 * Unlike the repository guards it fails closed: a command it cannot read that
 * mentions git is denied, and so is a payload it cannot read.
 *
 * Denied, for an excluded subcommand only:
 *   - global `-c`, `--config-env`, `--exec-path`, `--git-dir` (they name a config or a program)
 *   - global `-C DIR`, `env -C DIR` and `cd`/`pushd`/`popd` in the same call, into a directory that does
 *     not exist, lies outside the home directory, or comes from an expansion: its `.git/config` is not
 *     protected there and would run unsandboxed. Once the call changes directory, only an absolute path
 *     is accepted (a relative one depends on the earlier cd and on CDPATH, which is refused too)
 *   - a variable set anywhere in the call (a prefix, `env`, `export`, also with an expansion in its value)
 *     that makes git or a program it starts run something else: `PATH`, `LD_*`, `DYLD_*`, `GIT_DIR`,
 *     `GIT_CONFIG*`, `GIT_SSH_COMMAND`, `GIT_PAGER`, ..., and an editor (`GIT_EDITOR`, `GIT_SEQUENCE_EDITOR`,
 *     `EDITOR`, `VISUAL`) other than `true`, `:` or `false`
 *   - rebase: `--exec` and any abbreviation, and any short cluster holding `x`
 *   - fetch, pull: `--upload-pack` and any abbreviation; push: `--receive-pack`, `--exec` and any abbreviation
 *   - merge, rebase, pull, cherry-pick, revert: `--strategy` (and `-s` where it means that) naming
 *     anything but a built-in strategy, because git runs `git-merge-NAME` from the path
 *   - an argument built from an expansion that could be one of those options
 */
import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** The git subcommands in `sandbox.excludedCommands`. A test keeps this list equal to that one. */
export const EXCLUDED_SUBCOMMANDS = [
  "push", "fetch", "pull", "commit", "add", "checkout", "switch", "merge", "rebase", "reset",
  "restore", "stash", "branch", "tag", "rm", "mv", "cherry-pick", "revert",
];

const BUILTIN_STRATEGIES = new Set(["ort", "recursive", "resolve", "octopus", "ours", "subtree"]);

// Per subcommand: long options that are dangerous (an abbreviation of one counts), and short flags:
// `deny` runs a command, `strategy` names a strategy, `interactive` opens an editor, `arg` takes a value.
// `arg` holds only the short flags whose value is required (`-X ours`). `-S` (gpg-sign) is left out on
// purpose: its value is optional and only ever attached (`-SKEYID`), so a word after it is not a value.
// `value` lists the long options of that subcommand, written in full, that take their value as the next
// word: that word is a value and not an option, so an expansion there is fine. It is per subcommand on
// purpose: `-m` takes a value for merge but not for rebase, where `-m $X` could expand to `--exec=evil`.
const NONE = { deny: "", strategy: "", arg: "" };
const SPEC = {
  rebase: { long: ["exec", "strategy"], value: ["onto", "strategy-option"], short: { deny: "x", strategy: "s", arg: "sXC" } },
  fetch: { long: ["upload-pack"], value: ["jobs", "depth", "deepen", "server-option", "negotiation-tip"], short: { ...NONE, arg: "jo" } },
  pull: { long: ["upload-pack", "strategy"], value: ["strategy-option", "jobs", "depth", "cleanup"], short: { ...NONE, strategy: "s", arg: "sXjo" } },
  push: { long: ["receive-pack", "exec"], value: ["push-option", "repo"], short: { ...NONE, arg: "o" } },
  merge: { long: ["strategy"], value: ["message", "file", "strategy-option", "cleanup", "into-name"], short: { ...NONE, strategy: "s", arg: "sXmF" } },
  "cherry-pick": { long: ["strategy"], value: ["mainline", "strategy-option", "cleanup"], short: { ...NONE, arg: "mX" } },
  revert: { long: ["strategy"], value: ["mainline", "strategy-option", "cleanup"], short: { ...NONE, arg: "mX" } },
};

const RESERVED = new Set(["do", "then", "else", "elif", "if", "while", "until", "!", "{", "}", "time"]);
const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh"]);
const MAX_DEPTH = 8;

/** Index of the `)` that closes the `(` at `open`, skipping quotes. Throws if none. */
function matchParen(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const ch = src[i];
    if (ch === "\\") i++;
    else if (ch === "'") i = src.indexOf("'", i + 1);
    else if (ch === '"') {
      for (i++; i < src.length && src[i] !== '"'; i++) if (src[i] === "\\") i++;
    } else if (ch === "(") depth++;
    else if (ch === ")" && --depth === 0) return i;
    if (i < 0 || i >= src.length) break;
  }
  throw new Error("unbalanced parenthesis");
}

/** The text of an ANSI-C quoted string, `$'...'`, with its escapes decoded. Returns [text, indexAfter]. */
function ansiC(src, open) {
  let text = "";
  let i = open + 2;
  while (i < src.length && src[i] !== "'") {
    if (src[i] !== "\\") {
      text += src[i++];
      continue;
    }
    const c = src[i + 1];
    const simple = { n: "\n", t: "\t", r: "\r", a: "\x07", b: "\b", e: "\x1b", f: "\f", v: "\v", "\\": "\\", "'": "'", '"': '"' };
    let m;
    if (c in simple) {
      text += simple[c];
      i += 2;
    } else if (c === "x" && (m = /^[0-9a-fA-F]{1,2}/.exec(src.slice(i + 2)))) {
      text += String.fromCharCode(parseInt(m[0], 16));
      i += 2 + m[0].length;
    } else if ((m = /^[0-7]{1,3}/.exec(src.slice(i + 1)))) {
      text += String.fromCharCode(parseInt(m[0], 8));
      i += 1 + m[0].length;
    } else if ((c === "u" || c === "U") && (m = /^[0-9a-fA-F]{1,8}/.exec(src.slice(i + 2)))) {
      text += String.fromCodePoint(parseInt(m[0], 16));
      i += 2 + m[0].length;
    } else {
      text += "\\" + (c ?? "");
      i += 2;
    }
  }
  if (i >= src.length) throw new Error("unterminated $'' string");
  return [text, i + 1];
}

/**
 * Split a command line into simple commands, each a list of words
 * `{ value, prefix, dynamic }`. `value` is the text with the quoting removed.
 * `dynamic` is true when part of the word comes from an expansion the hook cannot
 * see (`$x`, `$(..)`, backticks, an unquoted brace list or glob), and `prefix` is the
 * literal text before the first such part. A `$( )` or backtick body is parsed as
 * commands of its own, a here-document body is dropped. Throws on a construct it
 * cannot read.
 */
export function parse(src, depth = 0) {
  if (depth > MAX_DEPTH) throw new Error("nested too deep");
  const commands = [];
  const heredocs = [];
  let words = [];
  let w = null;
  const start = () => (w ??= { value: "", prefix: "", dynamic: false });
  const lit = (t) => {
    start().value += t;
  };
  const dyn = (t) => {
    start();
    if (!w.dynamic) {
      w.dynamic = true;
      w.prefix = w.value;
    }
    w.value += t;
  };
  const endWord = () => {
    if (w) {
      if (!w.dynamic) w.prefix = w.value;
      words.push(w);
      w = null;
    }
  };
  const endCommand = () => {
    endWord();
    if (words.length > 0) commands.push(words);
    words = [];
  };
  const nested = (body) => commands.push(...parse(body, depth + 1));

  /** A `$...` expansion at `i` (not `$'`): consume it, return the index after it, or -1 when the `$` is a plain character. */
  const expansion = (i) => {
    const next = src[i + 1];
    if (next === "(") {
      const close = matchParen(src, i + 1);
      if (src[i + 2] !== "(") nested(src.slice(i + 2, close));
      dyn(src.slice(i, close + 1));
      return close + 1;
    }
    if (next === "{") {
      const end = src.indexOf("}", i);
      if (end < 0) throw new Error("unterminated expansion");
      dyn(src.slice(i, end + 1));
      return end + 1;
    }
    const m = /^\$(?:[A-Za-z_][A-Za-z0-9_]*|[0-9@*#?!$-])/.exec(src.slice(i));
    if (!m) return -1;
    dyn(m[0]);
    return i + m[0].length;
  };

  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];

    if (ch === "\\") {
      if (next !== "\n" && next !== undefined) lit(next);
      i += 2;
    } else if (ch === "'") {
      const end = src.indexOf("'", i + 1);
      if (end < 0) throw new Error("unterminated quote");
      lit(src.slice(i + 1, end));
      i = end + 1;
    } else if (ch === "$" && next === "'") {
      const [text, after] = ansiC(src, i);
      lit(text);
      i = after;
    } else if (ch === '"' || (ch === "$" && next === '"')) {
      i += ch === '"' ? 1 : 2;
      lit("");
      let closed = false;
      while (i < src.length) {
        const c = src[i];
        if (c === '"') {
          closed = true;
          i++;
          break;
        }
        if (c === "\\" && i + 1 < src.length) {
          const n = src[i + 1];
          if (n === "\n") lit("");
          else lit("$`\"\\".includes(n) ? n : c + n);
          i += 2;
        } else if (c === "`") {
          const end = src.indexOf("`", i + 1);
          if (end < 0) throw new Error("unterminated backtick");
          nested(src.slice(i + 1, end));
          dyn(src.slice(i, end + 1));
          i = end + 1;
        } else if (c === "$") {
          const after = expansion(i);
          if (after < 0) lit(src[i++]);
          else i = after;
        } else {
          lit(c);
          i++;
        }
      }
      if (!closed) throw new Error("unterminated quote");
    } else if (ch === "`") {
      const end = src.indexOf("`", i + 1);
      if (end < 0) throw new Error("unterminated backtick");
      nested(src.slice(i + 1, end));
      dyn(src.slice(i, end + 1));
      i = end + 1;
    } else if (ch === "$") {
      const after = expansion(i);
      if (after < 0) {
        lit(ch);
        i++;
      } else i = after;
    } else if (ch === "{") {
      // an unquoted brace list (`--{exec,x}`) or range expands to several words
      const end = src.slice(i).search(/[\s;&|()]/);
      const body = src.slice(i, end < 0 ? src.length : i + end);
      const close = body.indexOf("}");
      if (close > 0 && /,|\.\./.test(body.slice(1, close))) {
        dyn(body.slice(0, close + 1));
        i += close + 1;
      } else {
        lit(ch);
        i++;
      }
    } else if (ch === "*" || ch === "?") {
      dyn(ch);
      i++;
    } else if (ch === "#" && !w) {
      while (i < src.length && src[i] !== "\n") i++;
    } else if (ch === " " || ch === "\t" || ch === "\r") {
      endWord();
      i++;
    } else if (ch === "\n") {
      endCommand();
      let pos = i + 1;
      for (const hd of heredocs) {
        while (pos < src.length) {
          const stop = src.indexOf("\n", pos);
          const line = src.slice(pos, stop < 0 ? src.length : stop);
          pos = stop < 0 ? src.length : stop + 1;
          if ((hd.strip ? line.replace(/^\t+/, "") : line) === hd.delim) break;
        }
      }
      heredocs.length = 0;
      i = pos;
    } else if (ch === "<" && next === "<" && src[i + 2] !== "<" && src[i + 2] !== "(") {
      let j = i + 2;
      const strip = src[j] === "-";
      if (strip) j++;
      while (src[j] === " " || src[j] === "\t") j++;
      const quote = src[j] === "'" || src[j] === '"' ? src[j] : "";
      const stop = quote ? src.indexOf(quote, j + 1) : j + src.slice(j).search(/[\s;&|()<>]|$/);
      if (stop < 0) throw new Error("unterminated here-document tag");
      heredocs.push({ delim: src.slice(quote ? j + 1 : j, stop), strip });
      i = quote ? stop + 1 : stop;
      endWord();
    } else if (ch === "&" && (src[i - 1] === ">" || src[i - 1] === "<" || next === ">")) {
      lit(ch);
      i++;
    } else if (ch === ";" || ch === "|" || ch === "&" || ch === "(" || ch === ")") {
      endCommand();
      i++;
    } else {
      lit(ch);
      i++;
    }
  }
  endCommand();
  return commands;
}

function strategyProblem(name, dynamic) {
  if (dynamic || name === undefined) return "a merge strategy that is not written out, so it cannot be checked";
  return BUILTIN_STRATEGIES.has(name) ? null : `merge strategy "${name}" runs a git-merge-${name} program from the path`;
}

/** Judge the arguments after an excluded subcommand. Returns a reason, or null. */
function checkArguments(sub, args) {
  const spec = SPEC[sub];
  if (!spec) return null;
  for (let i = 0; i < args.length; i++) {
    const w = args[i];
    if (!w.dynamic && w.value === "--") return null;
    const text = w.dynamic ? w.prefix : w.value;
    if (w.dynamic && text === "") {
      return `the argument ${w.value} comes from an expansion and could be an option: write it out`;
    }
    if (!text.startsWith("-") || text === "-") continue;

    if (text.startsWith("--")) {
      const eq = text.indexOf("=");
      const name = eq < 0 ? text.slice(2) : text.slice(2, eq);
      if (w.dynamic && eq < 0) return `the option ${w.value} is built from an expansion: write it out`;
      if (eq < 0 && !w.dynamic && spec.value.includes(name)) {
        i++; // the next word is this option's value, whatever it looks like
        continue;
      }
      const option = spec.long.find((o) => o.startsWith(name));
      if (!option) continue;
      if (option === "strategy") {
        const next = args[i + 1];
        const problem = eq >= 0 ? strategyProblem(text.slice(eq + 1), w.dynamic) : strategyProblem(next?.value, next?.dynamic);
        if (problem) return problem;
        if (eq < 0) i++;
        continue;
      }
      return `--${option} makes git run a program (also as the abbreviation ${text.split("=")[0]})`;
    }

    const cluster = text.slice(1);
    let stopped = false;
    for (let k = 0; k < cluster.length && !stopped; k++) {
      const c = cluster[k];
      const rest = cluster.slice(k + 1);
      if (spec.short.deny.includes(c)) return `-${c} makes git run a command`;
      if (spec.short.strategy.includes(c)) {
        const next = args[i + 1];
        const problem = rest || w.dynamic ? strategyProblem(rest, w.dynamic) : strategyProblem(next?.value, next?.dynamic);
        if (problem) return problem;
        if (!rest) i++;
        stopped = true;
      } else if (spec.short.arg.includes(c)) {
        if (!rest && !w.dynamic) i++;
        stopped = true;
      }
    }
    if (w.dynamic && !stopped) return `the option ${w.value} is built from an expansion: write it out`;
  }
  return null;
}

const GLOBAL_WITH_VALUE = ["--git-dir", "--work-tree", "--namespace", "--config-env", "--super-prefix", "--attr-source"];
const GLOBAL_DENIED = ["--git-dir", "--config-env", "--exec-path"];

/** An assignment word `NAME=value`: the name, and the value (null when an expansion makes part of it). */
function assignment(w) {
  const m = /^([A-Za-z_][A-Za-z0-9_]*)=/.exec(w.dynamic ? w.prefix : w.value);
  return m ? { name: m[1], value: w.dynamic ? null : w.value.slice(m[0].length) } : null;
}

// Variables that make an excluded git command, or a program it starts, run something of the caller's
// choosing outside the sandbox: the program git is (PATH, LD_*, DYLD_*), its config and repository
// (GIT_DIR, GIT_CONFIG*), the transport, helpers and pager it starts, and the editors it opens.
const RISKY_NAME = /^(?:PATH|CDPATH|LD_[A-Z_]+|DYLD_[A-Z_]+|GIT_DIR|GIT_COMMON_DIR|GIT_TEMPLATE_DIR|GIT_SSH|GIT_SSH_COMMAND|GIT_PROXY_COMMAND|GIT_EXEC_PATH|GIT_ASKPASS|SSH_ASKPASS|SSH_ASKPASS_REQUIRE|GIT_EXTERNAL_DIFF|GIT_CONFIG[A-Z_0-9]*|GIT_PAGER|PAGER)$/;
const EDITOR_NAME = /^(?:GIT_SEQUENCE_EDITOR|GIT_EDITOR|EDITOR|VISUAL)$/;
// An editor that does nothing: `GIT_EDITOR=true git rebase --continue` is the usual way to avoid a prompt.
const HARMLESS_EDITOR = new Set(["true", ":", "false"]);

function environmentProblem(env) {
  for (const { name, value } of env) {
    if (RISKY_NAME.test(name)) return `${name} is set in this call: it makes git, or a program git starts, run something of the caller's choosing`;
    if (EDITOR_NAME.test(name) && (value === null || !HARMLESS_EDITOR.has(value))) {
      return `${name} is set in this call: git would open that program outside the sandbox (only true, : and false are allowed)`;
    }
  }
  return null;
}

/**
 * Does a directory the call moves git into lie under the home directory? An excluded git reads the
 * `.git/config` of that repository and runs what it names (`core.fsmonitor`, `core.sshCommand`) outside
 * the sandbox, and `denyWrite` protects `.git/config` only under home, so a repository that a sandboxed
 * command made in `/tmp` could carry its own. A directory from an expansion cannot be judged.
 */
function directoryProblem(dir, ctx) {
  const v = dir.value;
  if (v === null || (v.startsWith("~") && v !== "~" && !v.startsWith("~/"))) {
    return "a directory that comes from an expansion (a variable, a substitution, or ~user): write the path out";
  }
  // Once the call changes directory, a relative path no longer means what it does from the working
  // directory the hook sees (`cd a && cd ../../tmp/x`), and CDPATH changes where a relative cd goes.
  if (!(v.startsWith("/") || v === "~" || v.startsWith("~/")) && (dir.cd || ctx.moved)) {
    return `the relative directory ${v} in a call that changes directory (cd, pushd, popd, env -C): write an absolute path`;
  }
  const target = path.resolve(ctx.cwd, v === "~" || v.startsWith("~/") ? ctx.home + v.slice(1) : v);
  let resolved;
  try {
    resolved = realpathSync(target);
  } catch {
    return `the directory ${v}, which does not exist, so it cannot be judged (it may be made earlier in the call)`;
  }
  let home = ctx.home;
  try {
    home = realpathSync(ctx.home);
  } catch {
    // an unreadable home is compared as written
  }
  return resolved === home || resolved.startsWith(home + path.sep) ? null : `the directory ${v}, which is outside the home directory, where the sandbox does not protect its .git/config`;
}

function checkGit(args, ctx) {
  const denied = [];
  const dirs = [];
  let j = 0;
  for (; j < args.length; j++) {
    const w = args[j];
    if (w.dynamic) return null; // a subcommand built from an expansion cannot match an excluded command's text
    const v = w.value;
    if (v === "-C") {
      const target = args[j + 1];
      if (target) dirs.push({ value: target.dynamic ? null : target.value });
      j++;
    } else if (v === "-c") {
      denied.push("-c");
      j++;
    } else if (v.startsWith("--")) {
      const name = v.split("=")[0];
      if (GLOBAL_DENIED.includes(name)) denied.push(name);
      if (GLOBAL_WITH_VALUE.includes(name) && !v.includes("=")) j++;
    } else if (!v.startsWith("-")) break;
  }
  if (j >= args.length) return null;
  const sub = args[j].value;
  if (!EXCLUDED_SUBCOMMANDS.includes(sub)) return null;
  if (denied.length > 0) return `git ${denied[0]} before ${sub}: it names a config or a program that runs outside the sandbox`;
  const envProblem = environmentProblem(ctx.env);
  if (envProblem) return `git ${sub}: ${envProblem}`;
  for (const dir of [...ctx.dirs, ...dirs]) {
    const problem = directoryProblem(dir, ctx);
    if (problem) return `git ${sub} in ${problem}`;
  }
  const problem = checkArguments(sub, args.slice(j + 1));
  return problem ? `git ${sub}: ${problem}` : null;
}

/**
 * Walk past the words in front of a command: `VAR=x` assignments (also when an expansion makes part of
 * the value, which must not hide the command), `if`/`do`/`!`, and wrappers. Returns the assignments,
 * the index of the command word, and the script of an `env -S` string, which env splits into a command.
 */
function leading(words) {
  const env = [];
  const dirs = [];
  let script = null;
  let i = 0;
  while (i < words.length) {
    const w = words[i];
    const a = assignment(w);
    if (a) {
      env.push(a);
      i++;
      continue;
    }
    if (w.dynamic) break;
    const v = w.value;
    if (RESERVED.has(v) || ["command", "builtin", "nohup", "noglob", "exec"].includes(v)) i++;
    else if (v === "env") {
      i++;
      while (i < words.length) {
        const x = words[i];
        const b = assignment(x);
        if (b) {
          env.push(b);
          i++;
        } else if (!x.dynamic && /^(?:-[A-Za-z]*S|--split-string)/.test(x.value)) {
          const attached = x.value.replace(/^(?:-[A-Za-z]*S|--split-string=?)/, "");
          script = attached || words[i + 1]?.value || "";
          return { env, dirs, i: words.length, script };
        } else if (!x.dynamic && (x.value === "-C" || x.value === "--chdir" || /^-C./.test(x.value) || x.value.startsWith("--chdir="))) {
          // env changes directory before it runs the command
          const attached = x.value.replace(/^(?:-C|--chdir=?)/, "");
          const target = attached ? { dynamic: false, value: attached } : words[i + 1];
          dirs.push({ value: !target || target.dynamic ? null : target.value });
          i += attached ? 1 : 2;
        } else if (!x.dynamic && x.value.startsWith("-")) i += ["-u", "-P"].includes(x.value) ? 2 : 1;
        else break;
      }
    } else if (v === "nice" || v === "stdbuf") {
      i++;
      while (i < words.length && words[i].value.startsWith("-")) i += words[i].value === "-n" ? 2 : 1;
    } else if (v === "timeout") {
      i++;
      while (i < words.length && words[i].value.startsWith("-")) i += ["-s", "-k"].includes(words[i].value) ? 2 : 1;
      i++;
    } else break;
  }
  return { env, dirs, i, script };
}

const EXPORTERS = new Set(["export", "declare", "typeset", "readonly", "local"]);

/** First pass: the variables a command sets, for the whole call. An `export` in one command reaches a git in the next. */
function collect(words, ctx) {
  const { env, dirs, i } = leading(words);
  ctx.env.push(...env);
  if (dirs.length > 0) {
    ctx.moved = true;
    ctx.dirs.push(...dirs);
  }
  const head = words[i];
  if (head && !head.dynamic && EXPORTERS.has(head.value)) {
    for (const w of words.slice(i + 1)) {
      const a = assignment(w);
      if (a) ctx.env.push(a);
    }
  }
  if (head && !head.dynamic && ["cd", "pushd", "popd"].includes(head.value)) {
    ctx.moved = true;
    const target = words.slice(i + 1).find((w) => w.dynamic || !w.value.startsWith("-") || w.value === "-");
    if (target) ctx.dirs.push({ value: target.dynamic || target.value === "-" ? null : target.value, cd: true });
    else if (head.value === "popd") ctx.dirs.push({ value: null, cd: true }); // back to a directory the hook cannot see
  }
}

function inspect(words, ctx, depth) {
  const { i, script } = leading(words);
  if (script !== null) return inspectScript(script, ctx, depth + 1);
  const head = words[i];
  if (!head || head.dynamic) return null;
  const name = head.value.split("/").pop();
  const rest = words.slice(i + 1);
  if (name === "git") return checkGit(rest, ctx);
  if (SHELLS.has(name)) {
    const flag = rest.findIndex((w) => /^-[A-Za-z]*c[A-Za-z]*$/.test(w.value));
    if (flag >= 0 && rest[flag + 1]) return inspectScript(rest[flag + 1].value, ctx, depth + 1);
  }
  if (name === "eval") return inspectScript(rest.map((w) => w.value).join(" "), ctx, depth + 1);
  return null;
}

function inspectScript(script, ctx, depth) {
  if (depth > MAX_DEPTH) throw new Error("nested too deep");
  const commands = parse(script);
  for (const c of commands) collect(c, ctx);
  for (const c of commands) {
    const problem = inspect(c, ctx, depth);
    if (problem) return problem;
  }
  return null;
}

/**
 * Judge one Bash command.
 * @param {string} command
 * @param {{ cwd?: string, home?: string }} [where] the directory the call runs in, and the home directory
 * @returns {{ deny: string | null }} `deny` is the reason to refuse it, or null
 */
export function evaluate(command, where = {}) {
  try {
    const ctx = { env: [], dirs: [], moved: false, cwd: where.cwd || process.cwd(), home: where.home || process.env.HOME || homedir() };
    return { deny: inspectScript(command, ctx, 0) };
  } catch {
    return { deny: /\bgit\b/.test(command) ? "git is in a command this hook cannot read completely, so it cannot judge it" : null };
  }
}

function refuse(reason) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: `monte3l managed policy: ${reason}`,
      },
    }),
  );
}

function main() {
  let raw = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => (raw += chunk));
  process.stdin.on("end", () => {
    let command;
    let cwd;
    try {
      const payload = JSON.parse(raw);
      command = payload?.tool_input?.command;
      cwd = typeof payload?.cwd === "string" ? payload.cwd : undefined;
    } catch {
      refuse("the hook payload could not be read");
      return;
    }
    if (typeof command !== "string") return;
    const { deny } = evaluate(command, { cwd });
    if (deny) refuse(deny);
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
