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
 * (only `node:` imports) and edit it here, never in the settings file. Its shell parser (`parse`,
 * `leading`) is also the library of `guard-repo-scope.mjs`, which the embedder ships beside it.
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
 *
 * Denied whatever the options: `git commit` or `git push` chained with another command in the same call
 * (`&&`, `||`, `;`, `|`, `&`, a new line). The sandbox exclusion matches the whole call, so the chained form runs
 * sandboxed and fails; the reason says to run it as a call of its own (tracker: M3L-268).
 */
import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** The git subcommands in `sandbox.excludedCommands`. A test keeps this list equal to that one. */
export const EXCLUDED_SUBCOMMANDS = [
  "push", "fetch", "pull", "commit", "add", "checkout", "switch", "merge", "rebase", "reset",
  "restore", "stash", "branch", "tag", "rm", "mv", "cherry-pick", "revert", "worktree",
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
  fetch: { long: ["upload-pack"], value: ["depth", "deepen", "server-option", "negotiation-tip"], short: { ...NONE, arg: "o" } },
  pull: { long: ["upload-pack", "strategy"], value: ["strategy-option", "depth", "cleanup"], short: { ...NONE, strategy: "s", arg: "sXo" } },
  push: { long: ["receive-pack", "exec"], value: ["push-option", "repo"], short: { ...NONE, arg: "o" } },
  merge: { long: ["strategy"], value: ["message", "file", "strategy-option", "cleanup", "into-name"], short: { ...NONE, strategy: "s", arg: "sXmF" } },
  "cherry-pick": { long: ["strategy"], value: ["mainline", "strategy-option", "cleanup"], short: { ...NONE, arg: "mX" } },
  revert: { long: ["strategy"], value: ["mainline", "strategy-option", "cleanup"], short: { ...NONE, arg: "mX" } },
};

const RESERVED = new Set(["do", "then", "else", "elif", "if", "while", "until", "!", "{", "}", "time"]);
const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh"]);
const MAX_DEPTH = 8;

/**
 * The tag of the here-document whose `<<` is at `at`: the delimiter with its quoting removed the way a
 * word's is (`<<\\EOF`, `<<"E"OF` and `<<EOF` all end at a line `EOF`), whether any of it was quoted (a
 * quoted tag makes the body literal), and where the tag ends. Throws on a tag it cannot read.
 */
function heredocTag(src, at) {
  let j = at + 2;
  const strip = src[j] === "-";
  if (strip) j++;
  while (src[j] === " " || src[j] === "\t") j++;
  let delim = "";
  let quoted = false;
  while (j < src.length && !/[\s;&|()<>]/.test(src[j])) {
    const c = src[j];
    if (c === "'") {
      const end = src.indexOf("'", j + 1);
      if (end < 0) throw new Error("unterminated here-document tag");
      delim += src.slice(j + 1, end);
      j = end + 1;
      quoted = true;
    } else if (c === '"') {
      let k = j + 1;
      for (; k < src.length && src[k] !== '"'; k++) {
        // in double quotes a backslash goes only before $ ` " \ and a newline: `<<"E\OF"` ends at a line `E\OF`
        if (src[k] === "\\" && k + 1 < src.length && "$`\"\\\n".includes(src[k + 1])) k++;
        delim += src[k];
      }
      if (k >= src.length) throw new Error("unterminated here-document tag");
      j = k + 1;
      quoted = true;
    } else if (c === "\\") {
      if (j + 1 >= src.length) throw new Error("unterminated here-document tag");
      delim += src[j + 1];
      j += 2;
      quoted = true;
    } else if (c === "$" && src[j + 1] === "'") {
      const [text, after] = ansiC(src, j);
      delim += text;
      j = after;
      quoted = true;
    } else {
      delim += c;
      j++;
    }
  }
  if (delim === "") throw new Error("empty here-document tag");
  return { delim, strip, quoted, end: j };
}

/** The body of a here-document that starts at `from`, and the index after its closing line. Throws when it never closes. */
function heredocBody(src, from, tag) {
  let pos = from;
  let body = "";
  const next = () => {
    const stop = src.indexOf("\n", pos);
    const text = src.slice(pos, stop < 0 ? src.length : stop);
    pos = stop < 0 ? src.length : stop + 1;
    return text;
  };
  while (pos < src.length) {
    let line = next();
    // an unquoted body joins a line that ends in an odd number of backslashes with the next one, and
    // that joined line is what is compared with the delimiter (`E\` then `OF` closes a `<<EOF`)
    while (!tag.quoted && (line.length - line.replace(/\\+$/, "").length) % 2 === 1 && pos < src.length) line = line.slice(0, -1) + next();
    if ((tag.strip ? line.replace(/^\t+/, "") : line) === tag.delim) return { body, pos };
    body += `${line}\n`;
  }
  throw new Error("unterminated here-document");
}

/** Index of the backtick that closes the one at `at`; a backslash escapes the next character. Throws if none. */
function backtickEnd(src, at) {
  for (let k = at + 1; k < src.length; k++) {
    if (src[k] === "\\") k++;
    else if (src[k] === "`") return k;
  }
  throw new Error("unterminated backtick");
}

/**
 * Index of the `)` that closes the `(` at `open`, skipping quotes and here-document bodies. Throws if none.
 * In arithmetic (`$(( ))`, `(( ))`) `<<` is a shift, so no here-document is looked for.
 */
function matchParen(src, open, arithmetic = false) {
  let depth = 0;
  const pending = [];
  for (let i = open; i < src.length; i++) {
    const ch = src[i];
    if (ch === "\\") i++;
    else if (ch === "$" && src[i + 1] === "'") i = ansiC(src, i)[1] - 1; // `\'` is an escaped quote in here
    else if (ch === "'") i = src.indexOf("'", i + 1);
    else if (ch === "`") i = backtickEnd(src, i);
    else if (ch === '"') {
      for (i++; i < src.length && src[i] !== '"'; i++) {
        if (src[i] === "\\") i++;
        else if (src[i] === "`") i = backtickEnd(src, i);
        else if (src[i] === "$" && src[i + 1] === "(") i = matchParen(src, i + 1, src[i + 2] === "("); // its quotes are its own
      }
    } else if (!arithmetic && ch === "<" && src[i + 1] === "<" && src[i + 2] !== "<" && src[i + 2] !== "(") {
      const tag = heredocTag(src, i);
      pending.push(tag);
      i = tag.end - 1;
    } else if (ch === "\n" && pending.length > 0) {
      // the bodies start on the next line: a quote or a parenthesis in one is text, not shell
      for (const tag of pending) i = heredocBody(src, i + 1, tag).pos - 1;
      pending.length = 0;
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
  // A command from a `$( )`, backtick or here-document body is marked `nested`: it runs inside a word of
  // another command, so it does not make the call a chain (chainProblem)
  const nested = (body) => {
    for (const c of parse(body, depth + 1)) {
      c.nested = true;
      commands.push(c);
    }
  };
  /**
   * The index of the last `)` of the arithmetic command `(( ... ))` at `at`, or -1 when it is not one. Bash's
   * rule: it is arithmetic only when the `)` that closes the second `(` is at once followed by another `)`.
   * `((git x); (true))` is two nested subshells, and they run.
   */
  let arithmeticEnd = -1;
  const endOfArithmeticCommand = (at) => {
    try {
      const inner = matchParen(src, at + 1, true);
      return src[inner + 1] === ")" ? inner + 1 : -1;
    } catch {
      return -1;
    }
  };
  /**
   * An arithmetic expression: text, except that the shell runs a `$( )` or backtick in it. A quote in one is
   * refused: arithmetic has no use for it, and it is where this parser and the shell could disagree about
   * where the expression ends, so the input goes to the deny-if-it-mentions-git path.
   */
  const arithmeticBody = (text) => {
    if (/['"]/.test(text)) throw new Error("a quote in arithmetic");
    substitutions(text);
  };
  /** The body of an unquoted here-document is text, except that the shell runs a `$( )` or backtick in it. */
  const substitutions = (body) => {
    for (let k = 0; k < body.length; k++) {
      if (body[k] === "\\") k++;
      else if (body[k] === "`") {
        const end = body.indexOf("`", k + 1);
        if (end < 0) throw new Error("unterminated backtick");
        nested(body.slice(k + 1, end));
        k = end;
      } else if (body[k] === "$" && body[k + 1] === "(") {
        // the same rule as in expansion(): `$(( ))` is arithmetic only when the paren closing the second `(`
        // is at once followed by `)`; otherwise it is a substitution that holds a subshell, and that runs
        let inner = -1;
        if (body[k + 2] === "(") {
          try {
            inner = matchParen(body, k + 2, true);
          } catch {
            inner = -1;
          }
        }
        if (inner >= 0 && body[inner + 1] === ")") {
          arithmeticBody(body.slice(k + 3, inner));
          k = inner + 1;
        } else {
          const close = matchParen(body, k + 1);
          nested(body.slice(k + 2, close));
          k = close;
        }
      }
    }
  };

  /** A `$...` expansion at `i` (not `$'`): consume it, return the index after it, or -1 when the `$` is a plain character. */
  const expansion = (i) => {
    const next = src[i + 1];
    if (next === "(") {
      let close = -1;
      if (src[i + 2] === "(") {
        // `$(( ))` is arithmetic only when the `)` closing the second `(` is at once followed by `)`;
        // otherwise it is a substitution that holds a subshell: `$((git x); true)`
        try {
          const inner = matchParen(src, i + 2, true);
          if (src[inner + 1] === ")") {
            close = inner + 1;
            // the text is not commands, but the shell still runs a `$( )` or backtick in it
            arithmeticBody(src.slice(i + 3, inner));
          }
        } catch (error) {
          if (/quote in arithmetic/.test(error.message)) throw error; // fail closed, do not reread it as a subshell
          close = -1;
        }
      }
      if (close < 0) {
        close = matchParen(src, i + 1);
        nested(src.slice(i + 2, close));
      }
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
      for (const tag of heredocs) {
        const { body, pos: after } = heredocBody(src, pos, tag);
        pos = after;
        if (!tag.quoted) substitutions(body);
      }
      heredocs.length = 0;
      i = pos;
    } else if (ch === "<" && next === "<" && src[i + 2] !== "<" && src[i + 2] !== "(") {
      const tag = heredocTag(src, i);
      heredocs.push(tag);
      i = tag.end;
      endWord();
    } else if (ch === "&" && (src[i - 1] === ">" || src[i - 1] === "<" || next === ">")) {
      lit(ch);
      i++;
    } else if (ch === "(" && next === "(" && !w && (arithmeticEnd = endOfArithmeticCommand(i)) > 0) {
      // `(( ))` where a command can start (not `<((`, which is a process substitution) is arithmetic: `<<` is
      // a shift there and the text is not commands, but a substitution in it runs
      endCommand();
      arithmeticBody(src.slice(i + 2, arithmeticEnd - 1));
      i = arithmeticEnd + 1;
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
  const m = /^([A-Za-z_][A-Za-z0-9_]*)\+?=/.exec(w.dynamic ? w.prefix : w.value); // NAME=v and NAME+=v
  return m ? { name: m[1], value: w.dynamic ? null : w.value.slice(m[0].length) } : null;
}

// Variables that make an excluded git command, or a program it starts, run something of the caller's
// choosing outside the sandbox: the program git is (PATH, LD_*, DYLD_*), its config and repository
// (GIT_DIR, GIT_CONFIG*), the transport, helpers and pager it starts, and the editors it opens.
const RISKY_NAME = /^(?:PATH|CDPATH|HOME|XDG_CONFIG_HOME|LD_[A-Z_]+|DYLD_[A-Z_]+|GIT_DIR|GIT_COMMON_DIR|GIT_WORK_TREE|GIT_INDEX_FILE|GIT_OBJECT_DIRECTORY|GIT_ALTERNATE_OBJECT_DIRECTORIES|GIT_CEILING_DIRECTORIES|GIT_REDIRECT_STDERR|GIT_TRACE[A-Z_0-9]*|GIT_TEMPLATE_DIR|GIT_SSH|GIT_SSH_COMMAND|GIT_PROXY_COMMAND|GIT_EXEC_PATH|GIT_ASKPASS|SSH_ASKPASS|SSH_ASKPASS_REQUIRE|GIT_EXTERNAL_DIFF|GIT_CONFIG[A-Z_0-9]*|GIT_PAGER|PAGER)$/;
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
 * Where `target` leads from `base`, the way the kernel resolves it: each part is followed through its
 * symlinks before the next `..` is applied. `path.resolve` collapses `link/..` on paper, to the parent of
 * `link`, where the kernel goes to the parent of what `link` points at. Throws when a part does not exist.
 */
function physicalPath(base, target) {
  let current = realpathSync(path.isAbsolute(target) ? path.parse(target).root : base);
  for (const part of target.split(path.sep)) {
    if (part === "" || part === ".") continue;
    current = part === ".." ? path.dirname(current) : realpathSync(path.join(current, part));
  }
  return current;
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
  const written = v === "~" || v.startsWith("~/") ? ctx.home + v.slice(1) : v;
  const resolved = [];
  try {
    resolved.push(physicalPath(ctx.cwd, written));
    // bash's cd collapses `..` on paper before it calls chdir, so `cd /tmp/s/..` goes to /tmp even when s
    // points into home. git -C and env -C hand the path to the kernel, which follows the link first.
    if (dir.cd) resolved.push(realpathSync(path.resolve(ctx.cwd, written)));
  } catch {
    return `the directory ${v}, which does not exist, so it cannot be judged (it may be made earlier in the call)`;
  }
  let home = ctx.home;
  try {
    home = realpathSync(ctx.home);
  } catch {
    // an unreadable home is compared as written
  }
  const outside = resolved.some((p) => p !== home && !p.startsWith(home + path.sep));
  return outside ? `the directory ${v}, which is outside the home directory, where the sandbox does not protect its .git/config` : null;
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
      // each -C is relative to the one before it, so a second relative one is judged like a path after a cd
      if (target) dirs.push({ value: target.dynamic ? null : target.value, cd: dirs.length > 0 });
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

// GNU and BSD env options: 1 takes a value. A long option may be abbreviated (`--ch`), a short one sits in a cluster (`-iC`).
const ENV_LONG = { "ignore-environment": 0, null: 0, debug: 0, "list-signal-handling": 0, chdir: 1, unset: 1, "split-string": 1, argv0: 1, "block-signal": 1, "default-signal": 1, "ignore-signal": 1 };
const ENV_SHORT_FLAGS = "i0v";
const ENV_SHORT_VALUE = { C: "chdir", S: "split-string", u: "unset", P: "path", a: "argv0" };

/**
 * One option of `env` at `words[i]`, read the way getopt does. Returns its kind (`chdir`, `split-string` or
 * another), its value (null when it is not there or comes from an expansion) and the index after it.
 * Throws on an option it does not know, because `env -X git fetch` might be `-C` in a spelling it missed.
 */
function envOption(words, i) {
  const text = words[i].value;
  const following = (attached) =>
    attached ? { value: attached, next: i + 1 } : { value: words[i + 1] && !words[i + 1].dynamic ? words[i + 1].value : null, next: i + 2 };
  if (text.startsWith("--")) {
    const eq = text.indexOf("=");
    const name = eq < 0 ? text.slice(2) : text.slice(2, eq);
    const matches = Object.keys(ENV_LONG).filter((o) => o.startsWith(name));
    if (name === "" || matches.length !== 1) throw new Error(`env option ${text} is unknown or ambiguous`);
    return ENV_LONG[matches[0]] === 0 ? { kind: matches[0], next: i + 1 } : { kind: matches[0], ...following(eq < 0 ? "" : text.slice(eq + 1)) };
  }
  const cluster = text.slice(1);
  for (let k = 0; k < cluster.length; k++) {
    const c = cluster[k];
    if (ENV_SHORT_FLAGS.includes(c)) continue;
    if (c in ENV_SHORT_VALUE) return { kind: ENV_SHORT_VALUE[c], ...following(cluster.slice(k + 1)) };
    throw new Error(`env option ${text} is unknown`);
  }
  return { kind: "flags", next: i + 1 };
}

/**
 * Walk past the words in front of a command: `VAR=x` assignments (also when an expansion makes part of
 * the value, which must not hide the command), `if`/`do`/`!`, and wrappers. Returns the assignments,
 * the index of the command word, and the script of an `env -S` string, which env splits into a command.
 */
export function leading(words) {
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
    if (RESERVED.has(v)) i++;
    else if (["command", "builtin", "nohup", "noglob", "exec"].includes(v)) {
      i++;
      // their options (`command -p`, `exec -a NAME`, `exec -c`) come before the command
      while (i < words.length && !words[i].dynamic && words[i].value.startsWith("-") && words[i].value !== "--") i += v === "exec" && words[i].value === "-a" ? 2 : 1;
    } else if (v === "env") {
      i++;
      while (i < words.length) {
        const x = words[i];
        const b = assignment(x);
        if (b) {
          env.push(b);
          i++;
        } else if (x.dynamic) {
          // an option, or the command, that comes from an expansion: it could be `-C /tmp/x`
          if (words.some((word) => /(?:^|\/)git$/.test(word.value))) throw new Error("an env option from an expansion in front of git");
          break;
        } else if (x.value === "--") {
          i++;
          break;
        } else if (x.value.startsWith("-")) {
          const option = envOption(words, i);
          if (option.kind === "chdir") dirs.push({ value: option.value });
          // env -P ALTPATH looks the command up there: the same as setting PATH
          if (option.kind === "path") env.push({ name: "PATH", value: option.value });
          if (option.kind === "split-string") return { env, dirs, i: words.length, script: option.value ?? "" };
          i = option.next;
        } else break;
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
  // An option where the command should be: a wrapper whose options this hook does not know. Fail closed.
  if (head.value.startsWith("-") && words.some((w) => /(?:^|\/)git$/.test(w.value))) throw new Error("an unknown wrapper in front of git");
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

/** The git subcommands that may not share a call with another command (tracker: M3L-268). */
export const ALONE_SUBCOMMANDS = ["commit", "push"];

/** The subcommand of a git command's arguments: the first word that is no global option, or null. */
function subcommand(args) {
  for (let j = 0; j < args.length; j++) {
    const w = args[j];
    if (w.dynamic) return null;
    if (w.value === "-C" || w.value === "-c" || GLOBAL_WITH_VALUE.includes(w.value)) j++;
    else if (!w.value.startsWith("-")) return w.value;
  }
  return null;
}

/**
 * A `git commit` or `git push` chained with another command in one call (`&&`, `||`, `;`, `|`, `&` or a new
 * line), or null. The sandbox exclusions (`git commit *`, `git push *`) match the whole call, so a chained one
 * runs inside the sandbox, where signing and the push credentials are out of reach. A command substitution
 * or here-document inside the git command (`-m "$(cat <<EOF ...)"`) is part of it and does not count.
 */
function chainProblem(commands) {
  const top = commands.filter((c) => !c.nested);
  if (top.length < 2) return null;
  for (const words of top) {
    const { i } = leading(words);
    const head = words[i];
    if (!head || head.dynamic || head.value.split("/").pop() !== "git") continue;
    const sub = subcommand(words.slice(i + 1));
    if (ALONE_SUBCOMMANDS.includes(sub)) {
      return `git ${sub} is chained with another command in this call (&&, ||, ;, |, & or a new line). The sandbox exclusion for git ${sub} matches only a call that is git ${sub} alone, so this one would run sandboxed and fail. Run each command as its own Bash call: a cd or git add first, then git ${sub} by itself, and read its output in the next call instead of piping it`;
    }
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
    return { deny: inspectScript(command, ctx, 0) ?? chainProblem(parse(command)) };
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

// Run when started as a script, or inline (`node -e`, where argv[1] is not set); not when imported. The
// repository-scope hook imports this file inline as a library (bin/managed-hook.mjs): the command sets
// `globalThis.monte3lLibrary` before the import, so this module does not read stdin as a second hook.
const isEntry = (() => {
  if (!process.argv[1]) return !globalThis.monte3lLibrary;
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
})();
if (isEntry) main();
