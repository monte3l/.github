# CLAUDE.md reference

> [!NOTE]
> This is the standard a repository's `.claude/CLAUDE.md` is written and audited against, not a file to copy.
> The guidance for each section is in HTML comments, which GitHub hides: open the file as **Code** to read it.
> The visible text is an example for an invented pnpm package.

<!--
About this file (tracker: M3L-337)

What it is
  A superset of the sections a project CLAUDE.md may need. Keep the ones that earn their lines and
  drop the rest. A new repository starts from `blueprint/files/claude-md`, which is the short form.
  The file is not named CLAUDE.md on purpose: Claude Code loads a CLAUDE.md in a subdirectory
  when it works with another file there, so that name would load this example as instructions.

How to read it
  Each section has a comment with:
    Use            what the section is for
    Status         Recommended, Optional or Niche
    Best practice  how to write it well
    Model notes    how a model tier uses it, where that changes what you write
  Model notes are the author's judgment unless they are marked [verified], which means an
  Anthropic page says it. [inferred] marks a step beyond what the page says.
  The mechanics were read in the Claude Code docs on 2026-12-15. The sources are at the end.

Location
  The monte3l default is `.claude/CLAUDE.md`. It is required in a plugin repository: the plugin
  validator warns about a CLAUDE.md at the root, see "Claude Code plugins" in the blueprint README.
  Claude Code accepts `./CLAUDE.md` too. Personal notes go in a gitignored `CLAUDE.local.md`.

Comments are free
  Claude Code strips block-level HTML comments before it puts a CLAUDE.md in the context, so notes
  to maintainers cost no tokens. Comments inside a fenced code block stay, and the Read tool shows
  all of them.

Length
  Keep the text outside comments under 200 lines. A longer file uses more context and is followed
  less well. Move a multi-step procedure to a skill, and a rule for one part of the codebase to a
  path-scoped file in `.claude/rules/`. An `@path` import helps to organize but saves no context,
  because the imported file loads in full at launch.

What to leave out
  Two questions from the best-practices page: could Claude find this by reading the code, and
  would it go and look? If both are yes, leave it out.
  A table or list of the files in `.claude/rules/` is one such case: see "Org sections" below.
  `/doctor` applies the same test: it cuts directory layouts, dependency lists and architecture
  overviews, and keeps pitfalls, rationale and conventions that differ from tool defaults.
  `/doctor prompt-audit` (v2.1.283 or later) reports instructions written for older models,
  references to missing files or commands, and contradictions between instruction files. It changes
  nothing until you ask. Run it after a model migration.

Size limits
  At launch: on a 200K context window, a warning starts at 40,000 characters per file, and another
  when smaller files add up past a combined limit. A file over 4 MiB is skipped.
  On demand (a subdirectory CLAUDE.md, a path-scoped rule): from v2.1.309, Claude receives only the
  start of a file over the per-file limit. The limit is 40,000 characters on a 200K window and
  150,000 on a 1M window for models later than Opus 4.6 and Sonnet 4.6.

Guidance and enforcement
  CLAUDE.md reaches Claude as a user message after the system prompt. It is context, and nothing
  guarantees that a line is followed. What must happen every time goes in a hook, a deny rule or
  managed settings. A hook that must block needs `"onFailure": "block"`, or a crash lets the call
  through. Adding capitals or IMPORTANT to a line that is missed does not fix it: shorten
  the file, or move the line to a hook.
  Auto memory is weaker still: from v2.1.348, Claude Code no longer presents its `MEMORY.md` as
  instructions to follow exactly, and the changelog says to put strict rules in CLAUDE.md.
  The project-root file survives `/compact`. A nested CLAUDE.md and a path-scoped rule load again
  when Claude next works with a matching file. `/context all` shows what loaded at launch.

Remove stale caution [verified for Fable 5.2]
  Fable 5.2 follows cautious instructions closely, so old ones make it ask for approvals nobody
  needs. Anthropic's guide for it says to:
    - delete a caution whose reason no longer holds;
    - write the action, its scope and its reason where an exception exists, because the model
      treats "never" as absolute: "ask before deleting files", not "never delete files";
    - name the routine steps that need no approval;
    - narrow a stop condition such as "stop and review at the first error".
  It also follows style rules closely, so a hard limit on sentence length can make its prose choppy.

Write a check, not a ritual
  Opus 5 verifies its own work, and its guide says to remove lines such as "include a final
  verification step" or "double-check your answer": they cost tokens and improve nothing. The
  Opus 5.5 guide keeps the Opus 5 patterns as a starting point, and the Opus 5.6 guide says to keep
  Opus 5.5 prompts and change them only where you see a behavior it describes. [verified]
  Haiku 5.5 sometimes reports a code change as done without running a check at low and medium
  effort, and its guide asks for a real one: the tests, the type checker or the build. [verified]
  So state a check that passes or fails, and leave out "then re-check your work". That this suits
  every tier is [inferred].
  Leave out "think hard" and "be thorough" too: the effort level controls thinking.
-->

<!--
Project identity
  Use            : Say what the project is.
  Status         : Recommended.
  Best practice  : One sentence, for a reader who has never seen the repository. Add a second only for
                   a constraint that the code does not show. The org starter has the same shape.
-->

`<PACKAGE_NAME>` is a pnpm package that `<ONE_LINE_PURPOSE>`. It must not add a runtime dependency,
because it is loaded inside other people's editors.

## Tech stack

<!--
  Use            : Name the versions and tools Claude would otherwise guess wrong.
  Status         : Optional. `/doctor` cuts dependency lists, so keep only what changes the output.
  Best practice  : Put the manifest's path in backticks. Written as an `@` import, the whole file
                   loads into every session.
-->

- Node 26, pinned in `.node-version`. CI also runs the Maintenance lines.
- pnpm only. The lockfile is written by `pnpm install`, not by hand.
- Dependencies and scripts are in `package.json`.

## Environment setup

<!--
  Use            : The commands from a clone to a state where the checks run.
  Status         : Recommended when there is more than an install.
  Best practice  : Commands that can be pasted and run twice. Name a service the tests need and how to
                   start it. Give environment variables by name and purpose, without values. Do not
                   point at `.env.example`: the managed settings stop Claude from reading it.
                   Containers do not run in the org's sandbox, so say who starts them.
-->

```bash
pnpm install --frozen-lockfile   # dependencies from the lockfile
podman compose up -d db          # only for the integration tests, run by a person with `!` in front
```

The integration tests need `DATABASE_URL`, the connection string of the local test database.

## Commands

<!--
  Use            : The commands that check a change. Best practices calls the command that runs the
                   checks the single most useful line in the file.
  Status         : Recommended in every repository. In a new one, leave the starter's comment: the
                   groundwork bootstrap fills this section.
  Best practice  : Real commands that work today, with when to run each, and how to run one test file.
                   If a check must pass before Claude finishes, also enforce it with a Stop hook.
  No single command: Many repositories have no `pnpm verify`. Then list every command that makes up
                   the full check, in the order to run them, and say in one line that all of them
                   must pass. Do not invent a wrapper script only for this file. For example, a
                   repository with no package manager:
                     | Task      | Command                                                | When            |
                     | Tests     | `node --test --test-timeout=120000 "tests/*.test.mjs"` | Before a commit |
                     | Doc gate  | `node bin/check.mjs`                                   | Before a commit |
                     | One test  | `node --test --test-timeout=120000 tests/parse.test.mjs` | While you work |
                   followed by "Run both before a commit. Both must pass."
  Model notes    : Name the test runner. A smaller model may not infer it.
-->

| Task | Command | When |
| --- | --- | --- |
| Full check | `pnpm verify` | Before a commit |
| One test file | `node --test tests/parse.test.mjs` | While you work |
| Types | `pnpm tsc --noEmit` | After a change to a type |
| Lint | `pnpm lint` | Part of `pnpm verify` |

## Conventions

<!--
  Use            : Rules that the linter does not hold and the code does not show.
  Status         : Recommended.
  Best practice  : Write rules that can be checked: "use 2-space indentation", not "format nicely".
                   Leave to the linter what the linter enforces. One short example is better than a
                   long list. Do not describe the directory layout: Claude reads the repository. Keep
                   only the placement rules Claude cannot infer, one line each.
-->

- Formatting and import order belong to the linter. Do not format by hand.
- A public function has explicit types and no `any`.
- Placement: a file in `src/core/` does no input or output. Put that in `src/adapters/`.
- Placement: `src/legacy/` is still live, but do not copy its patterns into new code.
- Markdown follows m3l-design: bold and no italics, GitHub alerts matched to severity, plain
  sentences, tables for tabular data.

## Error handling

<!--
  Use            : Which error type the project settled on, and where an error becomes output.
  Status         : Optional. A decision that is not in the code belongs here, a pattern that is
                   everywhere in the code does not.
  Best practice  : Name the base class or helper, and the one place that handles it.
-->

- Throw a subclass of `AppError` from `src/core/errors.ts`, with a `code`. Do not throw strings.
- Only `src/cli.ts` turns an error into an exit code and a message.

```ts
export class NotFoundError extends AppError {
  constructor(name: string) {
    super("NOT_FOUND", `no entry named ${name}`);
  }
}
```

## Testing

<!--
  Use            : What "tested" means here, so that Claude writes the right tests.
  Status         : Recommended.
  Best practice  : Name the runner, what is mocked and what is real, and what a change must cover. A
                   long how-to belongs in a skill, and a rule for the test files only belongs in a
                   path-scoped rule.
-->

- Tests use `node:test` and `node:assert/strict`. Do not add another runner.
- Unit tests use no network and no database. Integration tests use the Podman services.
- The sandbox rules in `.claude/rules/sandbox-tests.md` apply. Change that file in `monte3l/.github`.
- New code has a test for the expected path and one for a failure. A bug fix has a test for its cause.

```js
test("parse rejects an unknown key", () => {
  assert.throws(() => parse("colour: red"), { code: "UNKNOWN_KEY" });
});
```

## Git workflow

<!--
  Use            : Branches, commit messages and pull requests.
  Status         : Recommended.
  Best practice  : Name the convention. Enforce a hard rule with a ruleset or a hook, and say here only
                   what Claude needs to get it right the first time. Claude Code adds its own commit
                   and pull request guidance. If this section sets those rules, turn the built-in
                   ones off with the `includeGitInstructions` setting or change the trailer text with
                   `attribution`, or the two compete.
-->

- Conventional Commits, made with `git commit -s` and signed. The `main` ruleset rejects anything else.
- Work in a worktree off a freshly fetched `origin/main`. A hook blocks edits in the main checkout.

## Decisions

<!--
  Use            : Why the structure is as it is, so that Claude does not undo it.
  Status         : Optional.
  Best practice  : Record the reason and what is out of scope, not an overview of the architecture.
                   Give the reason in one line. The long record is in a private space that Claude and
                   outside readers cannot open, so do not rely on a link to it.
  Ownership      : An opt-in for Fable 5.2. Anthropic's sentence "You are the owner and long-term
                   maintainer of this codebase, and its design is up to you." raised the share of runs
                   that consolidated duplicated code from under 10 to about 75 percent. Output tokens
                   rose by 70 to 80 percent, and unrequested changes appeared. A line that limits the
                   scope does not cancel it. Leave it out where a small change is wanted. [verified for
                   a system prompt, inferred for CLAUDE.md]
-->

- The parser is written by hand. A generated one was three times the package size.
- Out of scope: reading configuration over the network.

## Security

<!--
  Use            : Rules for secrets and for data.
  Status         : Recommended where the project handles either.
  Best practice  : Keep "never" for a rule with no exception, and back it with a deny rule or a
                   PreToolUse hook, because this file is only guidance.
-->

- Never write a secret, a token or a key into a file, a log or a test fixture.
- Validate input from outside the process where it enters, before any other code uses it.

## Performance

<!--
  Use            : Budgets for the paths where speed matters.
  Status         : Niche.
  Best practice  : Give a number and name the path. "Make it fast" cannot be checked.
-->

- Activation stays under 50 ms, measured by `pnpm bench`.

## Documentation

<!--
  Use            : What gets a comment or a page.
  Status         : Niche.
  Best practice  : Name the style and when a comment is needed.
-->

- A comment says **why**, not what. Exported functions have a TSDoc comment.

## Task workflow

<!--
  Use            : The changes that need a plan first.
  Status         : Optional.
  Best practice  : Name the risky path. Do not write "explore, then implement": Claude reads the code
                   before it edits without being told.
  Unattended runs: "Keep going until it is done" does not belong in this file, which also loads into
                   the sessions someone is watching. Best practices lists that line as advice to drop,
                   because it causes extra work more often than it fixes a stall. For a run nobody
                   watches, set `/goal` or a Stop hook, or put the line in that run's own prompt.
-->

- Use plan mode for changes under `src/adapters/migrations/`.

## Definition of done

<!--
  Use            : The bar a change must pass.
  Status         : Recommended. Where the bar must hold, enforce it with a Stop hook.
  Best practice  : Items that a command can check. State the bar, not a ritual. Where the repository
                   has no single check command, name the commands that must pass before a commit,
                   and keep the starter's line that a change is done when the check that exercises
                   it passes.
  Model notes    : The first line follows the Haiku 5.5 guide. [verified for a system prompt,
                   inferred for CLAUDE.md]
-->

- `pnpm verify` passes. A syntax-only check does not count. If no real check can run, say which one
  and why.
- A change to the public API has a test and an entry in the README.
- A new `TODO` names its issue.

## Forbidden patterns

<!--
  Use            : Mistakes that came back.
  Status         : Optional.
  Best practice  : Add a line when Claude makes the same mistake a second time. Give the scope and the
                   reason, and use "never" only where no exception exists. Remove a line when it no
                   longer applies. Move what must be guaranteed to a hook. This section is for an action
                   to avoid. A fact that explains a surprise goes under Gotchas, and a short file can keep
                   both there, as the starter does.
-->

- Do not edit `src/generated/` by hand. `pnpm generate` overwrites it.
- Do not add a dependency for something Node has built in. Each one has to pass a license review.

## Glossary

<!--
  Use            : Words that mean something particular here.
  Status         : Niche.
  Best practice  : One line per term, and only for a term that can be misread.
-->

- **Starter**: a file copied into a new repository and then owned by it.

## Gotchas

<!--
  Use            : Traps that cost time when nobody wrote them down.
  Status         : Recommended once there is one.
  Best practice  : The trap and the way around it. Remove it when it is fixed. Auto memory stays on one
                   machine, so a trap the whole team meets belongs here.
-->

- The integration tests hang instead of failing when the database is not running.

<!--
Org sections
  Several monte3l repositories have sections that are not in the list above. They earn their lines
  only in these cases:
    Agent Operating Model : the repository has a rule about delegation that the agents' own
                            descriptions do not carry, such as a review that must run before a pull
                            request. Say the rule. Do not list the agents.
    Freshness             : the repository holds facts with a review date, and Claude must know who may
                            move the date and what the check reports.
  Do not add a rules table, or any list of the files in `.claude/rules/`. Claude Code loads them by
  itself: a rule without `paths:` at launch, a path-scoped rule when Claude works with a matching file.
  A table repeats what the files already say, costs context in every session, and goes stale when a
  rule is added or renamed. If a rule must be known before a matching file is opened, remove its
  `paths:` so it loads at launch, instead of naming it here. A sentence that states a rule which
  holds everywhere and says which rule file has the detail is not a table, and may stay. The
  starter's line about `.claude/rules/sandbox-tests.md` stays, because it says where to change that
  file, not what it holds.
  Do not list the skills. Claude already sees the name and description of each skill it can start. A
  skill with `disable-model-invocation: true` is the exception, because its description is not in the
  context: name it only if Claude should suggest it.
-->

<!--
More than one package
  The repository's main CLAUDE.md holds what every package needs: the toolchain, the commands for the
  whole repository and the commit rules. What only one package needs goes in one of two places:
    A CLAUDE.md in the package       : its owner keeps it beside the code. It loads when Claude works with
                                       a file there, or at launch in a session started in that folder.
    A rule in `.claude/rules/`       : all conventions stay in one place, or one rule covers files in many
                                       folders, such as `**/*.test.ts`. With `paths:`, it loads with
                                       a matching file.
  The org's repositories keep their hooks in the root's `.claude/settings.json`, so start the session at
  the root. One started in a package folder still loads the CLAUDE.md files above it, but not that
  settings file: its hooks do not run and its permission rules do not apply.
-->

<!--
Extension points: use these before this file grows

`.claude/rules/*.md`
  A rule with `paths:` in its frontmatter loads when Claude reads, writes or edits a matching file, or
  views one with a command such as `cat`. This is what keeps context small. `paths` is the only field
  Claude Code reads. A rule without it loads at launch with the priority of `.claude/CLAUDE.md`.
  Symlinks work. A link to a target outside the working directory counts as an external import: it loads
  only after external imports are approved, and then only the rules without a `paths` field load.
  Personal rules go in `~/.claude/rules/` and load before the project's.

`.claude/skills/<name>/SKILL.md`
  The place for a procedure with steps, such as a release. The full text loads when the skill is used.
  Keep SKILL.md under 500 lines and put reference material in files beside it.

`.claude/agents/<name>.md`
  A subagent works in its own context window. `model` takes `fable`, `opus`, `sonnet`, `haiku`, a full
  model ID or `inherit`.
  A custom subagent loads CLAUDE.md. The built-in Explore and Plan agents skip it. Set
  `omitClaudeMd: true` (v2.1.271 or later) for a subagent that gets all it needs from its prompt.
  Subagents can be a large part of what a session costs, and Fable 5.2 delegates readily when prompts
  invite it. Review lines that say to delegate, and which model the subagents use. [verified]

`.claude/settings.json`
  Hooks and permission rules, for what must happen every time. Run checks from a Stop hook: exit code 2
  sends Claude back to work with the output. After eight blocks in a row with no tool call between them,
  Claude Code lets the turn end, so a Stop hook is a strong check and not a guarantee.
  `CLAUDE_CODE_STOP_HOOK_BLOCK_CAP` raises the limit. What must hold before a merge also needs a required
  check in CI.
  Use PostToolUse for a fast per-file step such as a formatter. An InstructionsLoaded hook logs which
  instruction files loaded, and why.
  In a monorepo, `claudeMdExcludes` skips other teams' files. A managed CLAUDE.md cannot be excluded.

Plugins and MCP servers
  A plugin packs skills, hooks, subagents and MCP servers together. Turn off a server that is not
  needed: its tool names and instructions take context even when it is idle.
-->

<!--
Imports
  `@path` puts a file into the context at launch, in full. A relative path starts from the file that
  holds the import, and imports nest up to four hops. A path in backticks or in a fenced block is not
  imported. An import that resolves outside the working directory is external: the first interactive
  session asks for approval, and if it is declined the external imports stay off.

  Import a file only when every session needs it. The org starter imports `docs/design.md` for this
  reason.
-->

<!--
AGENTS.md
  Claude Code reads AGENTS.md itself from v2.1.277. By default it does so only when there is no
  CLAUDE.md, `.claude/CLAUDE.md` or CLAUDE.local.md in the working directory or above it, so a
  CLAUDE.md hides an AGENTS.md beside it. The user's own file, a managed file and `.claude/rules/` do
  not count. In a repository that has both:
    - with nothing specific to Claude, delete CLAUDE.md;
    - otherwise make `@AGENTS.md` the first line of CLAUDE.md, as an import and not a symlink, because
      Edit and Write refuse to write through a link;
    - or set Project instructions to `claude-md-and-agents-md` in `/config` to read both.
-->

<!--
Which model to write for
  Write for the smallest model that will read the file, because custom subagents load it too. Rules that
  are concrete enough for Haiku 5.5 also work for the larger models. [inferred] Two exceptions:
    - write a check, not a ritual (see "Write a check, not a ritual" above);
    - do not add a bare "never" or a hard style limit for the small model's sake, because Fable 5.2
      takes both literally. Give the scope and the reason.
  The models themselves, their prices and their effort defaults change often, so they are not in this
  file. They belong in the knowledge wiki (its index is `knowledge/README.md`), where a claim has a
  source and a page has a review date.
-->

<!--
Sources, read on 2026-12-15
  https://code.claude.com/docs/en/memory
  https://code.claude.com/docs/en/best-practices
  https://code.claude.com/docs/en/sub-agents
  https://code.claude.com/docs/en/skills
  https://code.claude.com/docs/en/hooks
  https://code.claude.com/docs/en/large-codebases
  https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2
  https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-5
  https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5
  https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-haiku-5-5

Added on 2026-12-29 (tracker: M3L-409). Only these were read for the change, not the list above:
  https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6
  https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md (the 2.1.348 entry on auto memory)
-->
