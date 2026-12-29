# Claude Code prompt reference

> [!NOTE]
> This is the standard a structured prompt is written against, not a file to copy into a repository.
> Take the tags a prompt needs and drop the rest. Three sharp tags are better than twenty.

A structured prompt puts each kind of content in its own XML tag. This page says when that is worth doing, what each tag is for, and which tags a brief uses. The page about the instructions a repository keeps is the [CLAUDE.md reference](claude-md-reference.md).

Anthropic names no canonical tags. It recommends consistent, descriptive names, nested where the content has a hierarchy. [verified] The names below are the ones this organization uses.

| Mark | Meaning |
| --- | --- |
| [verified] | A page in [Sources](#sources) says it |
| [inferred] | A step beyond what the page says |
| No mark | This organization's own judgment |

## When to use it

| Prompt | Structure |
| --- | --- |
| A brief that hands a ticket to an agent | Required. See [Brief profile](#brief-profile) |
| The body of a new skill or a new agent | Required. A Markdown heading with the tag's name does the same job there |
| A system prompt for the Agent SDK, or a prompt for `claude -p` | Required |
| A prompt typed in a session | Optional |

In a session, Claude Code's documentation asks for a plain, specific prompt: name the file, the symptom, and what fixed looks like. [verified] Tags help when a prompt mixes instructions, context, examples and inputs. [verified] Briefs, skills, agents and SDK prompts usually do.

Skills and agents that exist already are aligned when their repository's instruction files are next audited. A skill is still created and edited through `/skill-creator`, see [Working with Claude Code](README.md#working-with-claude-code).

## Where the prompt runs

Choose this first, because some of the advice depends on it.

| Where | What Claude already has | What that changes |
| --- | --- | --- |
| Typed in a session | The repository's CLAUDE.md | Do not repeat it. `@path` puts a file's contents in the message. [verified] |
| Skill body | The session that started it | Keep `SKILL.md` under 500 lines, with the most important instructions near the top: after a compaction Claude Code keeps only the first 5,000 tokens of each skill, and 25,000 for all of them. Link each reference file from `SKILL.md` itself, one level deep. [verified] |
| Agent body | CLAUDE.md, but not the conversation | The body replaces Claude Code's own system prompt. A custom agent still loads the CLAUDE.md files, unless it sets `omitClaudeMd: true`. The built-in Explore and Plan agents skip them. [verified] So repeat a rule only for an agent that does not load the file and must follow it |
| SDK or `claude -p` | Depends on the flags | `claude -p` loads CLAUDE.md as a session does. With `--bare` it skips CLAUDE.md, hooks, skills, agents and MCP servers, so the prompt has to carry the stack and the check commands. [verified] |

## How to write it

- **Give the reason with the rule.** Claude generalizes from the explanation. [verified]
- **Say what to do** instead of what to avoid. [verified]
- **Use plain words.** Capitals and "CRITICAL: you MUST" can make a model over-apply a rule. [verified for Opus 4.5 and 4.6] A rule that cannot have an exception belongs in a hook or a deny rule. [verified]
- **Put long inputs first and the request last** in a pasted or SDK prompt with 20,000 tokens or more of material. Anthropic measured up to 30 percent better answers on complex inputs with several documents. [verified] A skill body is the other way round: instructions first, long material in linked files.
- **Leave out "think hard" and "be thorough".** The effort level controls thinking. In Claude Code, `ultrathink` asks for deeper reasoning in one turn. [verified]
- **Do not ask for the reasoning in the reply.** A model can decline that as `reasoning_extraction`. A short explanation of the answer is fine. [verified] This is why there is no `thinking` tag.

## The skeleton

An invented task in a TypeScript monorepo. It is self-contained, so it also works as an SDK prompt or a brief. In a session, delete the stack and command lines that CLAUDE.md already holds, and write the paths under `inputs` as `@path`. `@path` is documented for prompts you type, so elsewhere name the path in plain text and Claude reads the file.

```xml
<documents>
  <document index="1">
    <source>docs/adr/0012-cursor-pagination.md</source>
    <document_content>
      List endpoints move from offsets to opaque cursors. A list response holds
      items and nextCursor, and no longer holds total.
    </document_content>
  </document>
</documents>

<role>
  You are a senior TypeScript engineer who maintains pnpm monorepos.
</role>

<where>
  Repository: acme/shop. Branch from origin/main. Runs in a cloud session.
</where>

<context>
  Stack: pnpm workspaces, Node 26, strict TypeScript, ESM only, Vitest, and zod
  schemas at every boundary. apps/api imports packages/shared as @acme/shared.
  Why: offset pages repeat and skip rows when records are inserted between two
  requests, and counting the total is the slowest query on both lists. The
  mobile client already ignores total.
</context>

<task>
  Make PageQuery in packages/shared/src/schemas/page.ts cursor-based: a limit
  and an optional opaque cursor. paginate returns { items, nextCursor }, and
  GET /users and GET /orders return nextCursor.
</task>

<scope>
  In scope: packages/shared, and every caller of PageQuery or paginate in
  apps/api, not only the two routes named above.
  Out of scope: the database queries behind the lists, and the OpenAPI file.
  Report a problem you notice there instead of fixing it.
</scope>

<instructions>
  1. Change PageQuery to { limit, cursor? } and keep its type inferred from the
     schema.
  2. Encode the cursor as base64url of the last item's id. Decode it through a
     zod schema, so that a malformed cursor fails validation.
  3. Update paginate and its tests, then run pnpm tsc -b.
  4. Fix every caller that tsc -b reports in apps/api, and make the route tests
     assert nextCursor.
</instructions>

<constraints>
  - Add no dependency, because the lockfile is frozen for this release. Node's
    Buffer already encodes base64url.
  - Use unknown and narrow it instead of any or a type assertion, because a cast
    would hide a caller that still reads total.
  - Encode and decode real cursors in the tests. A hard-coded value would pass
    without testing the change.
  - Ask before changing a file outside packages/shared and apps/api.
</constraints>

<inputs>
  <file>packages/shared/src/schemas/page.ts</file>
  <file>packages/shared/src/paginate.ts</file>
  <file>apps/api/src/routes/users.ts</file>
  <exemplar>apps/api/src/routes/orders.ts</exemplar>
</inputs>

<examples>
  <example>
    <input>
      const { items, total } = paginate(users, query);
      res.json({ items, total });
    </input>
    <output>
      const { items, nextCursor } = paginate(users, query);
      res.json({ items, nextCursor });
    </output>
    <rationale>
      Only the response shape changes. The route has no cursor logic of its own.
    </rationale>
  </example>
</examples>

<workflow>
  After the change in packages/shared and before any edit in apps/api, list every
  caller it reaches. Stop and ask if one of them is outside the scope.
</workflow>

<tool_usage>
  Read the input files in one response. Find callers from the type errors that
  tsc -b reports, because a text search misses re-exports. Do this work yourself
  instead of delegating it.
</tool_usage>

<success_criteria>
  tsc -b, the tests and the linter pass. No list response in apps/api holds
  total. A malformed cursor returns a validation error.
</success_criteria>

<verification>
  Before you report the work as done, run these from the root and include each
  command with its output:
    pnpm tsc -b
    pnpm vitest run --project shared --project api
    pnpm eslint .
  If dependencies are missing, run pnpm install --frozen-lockfile first. If a
  check cannot run here, say which one and why.
</verification>

<output_format>
  A pull request, ready for review. Then a short summary in plain prose: what
  changed in each package, every caller you updated, and what you did not check.
</output_format>
```

## The tags

`task` is in every prompt. The others earn their place or stay out.

| Tag | Use it for | How to write it |
| --- | --- | --- |
| `documents` | Long reference material | At the top of a pasted or SDK prompt. Each `document` has an `index`, a `source` and a `document_content`. [verified] In a skill, use a linked file |
| `role` | The expertise and voice | One sentence is enough. [verified] Name a specialty, not "an expert in everything" |
| `where` | The repository, base branch and place the work runs | Only in a brief. A session already knows |
| `context` | What Claude cannot find, and why the task exists | Two questions: could Claude find this by reading the code, and would it go and look? If both are yes, leave it out. [verified] Give today's date if the model can search. [verified for Haiku 5.5] |
| `task` | The result, in one or two sentences | Describe the end state. Name the file, the symptom and what fixed looks like. [verified] Give a change that crosses packages as one task, with its call sites. [verified] If you want only ideas or a plan, say so |
| `scope` | How far the task goes, and where it stops | Give the breadth ("every caller, not only these two") and the limit. To get a fuller version, write "be ambitious" and list what it includes. [verified] |
| `instructions` | Steps, when their order matters | One per item. Do not write "minimize tool calls": Sonnet 5.5 then answers from its training more often. [verified] |
| `constraints` | Limits on how the work is done | One per line, each with its scope and reason. Fable 5.2 treats "never" as absolute, so write "ask before deleting files" where an exception exists. [verified] Name the actions that need approval, because a broad rule holds back routine work too. [verified for Fable 5.2] Mistakes to avoid go here too. There is no separate `forbidden` tag |
| `inputs` | The files or values to work on | `@path` in a typed prompt, a plain path elsewhere. For a skill, see [Arguments in a skill](#arguments-in-a-skill) |
| `examples` | The format or style you want | Three to five, relevant and different from each other, each in an `example` tag. [verified] The skeleton has one to stay short. A `rationale` line says why the output is right |
| `workflow` | A plan gate or a pause | For a risky change or one that crosses packages. In Claude Code, use plan mode: the plan is a file that is loaded again after a compaction. [verified] Do not write "explore, then implement". Claude reads the code before it edits |
| `tool_usage` | Which tools, and whether to delegate | Giving the same task to a subagent does not make the answer better. A separate review of the finished work, by an agent that has not seen it, does help. [verified] Name the skills to use here. Do not show Fable 5.2 a token budget. [verified] |
| `success_criteria` | The bar the result must pass | Items that a command can check. The same text works as a `/goal` condition: one measurable end state, the check that proves it, and what must not change. [verified] |
| `verification` | The check that proves it | A real check: the tests, the type checker or the build. Ask for the command and its output. [verified] Leave out "double-check your answer", see [Write a check, not a ritual](#write-a-check-not-a-ritual) |
| `output_format` | What to hand back | Say what to produce and how long it should be, because effort does not reliably change the length of a reply. [verified] |

### Arguments in a skill

Claude Code replaces these in a skill's text when the skill starts. [verified]

| Placeholder | Becomes |
| --- | --- |
| `$ARGUMENTS` | Everything typed after the skill's name |
| `$0`, `$1` or `$ARGUMENTS[0]` | One argument by position. The first is `0` |
| `$name` | An argument named in the `arguments` field of the frontmatter |

With no placeholder in the text, Claude Code adds a line `ARGUMENTS:` with the values at the end.

## Brief profile

A brief hands one ticket to an agent that has not seen the conversation. It passes seven checks, and each check has a tag. The rules for writing the text are in [How to write it](#how-to-write-it) and [The tags](#the-tags), so a brief's own instructions can point here and do not have to repeat them.

| Check | Tags | What has to be there |
| --- | --- | --- |
| Goal | `task` | One outcome and the ticket's key, with the files, the symptom or the result named |
| Where | `where` | One repository, the base branch, and where the work runs: the machine and the folder when it is not a cloud session |
| Context and why | `context` | Only what the agent cannot find in the repository: a decision, its history, the reason for the work |
| Done when | `success_criteria`, `verification` | A check that passes or fails, and the evidence to return |
| Approach | `workflow`, `tool_usage`, `instructions` | The preferred approach or a file to follow, the skills and tools to use, and the sources to trust |
| Boundaries | `scope`, `constraints` | The files and actions that are off limits and the steps that need approval, each with its scope and reason |
| Return | `output_format` | A pull request or a report, and its shape |

- All seven checks have content. Within a check, use the tags that the ticket needs.
- `role`, `documents`, `inputs` and `examples` are extras. Add one when it changes the result.
- An agent that does not share the writer's memory needs each fact written out in `context`.
- If a check is open to more than one reading, ask before sending the brief. Do not fill the gap with an assumption.

## Write a check, not a ritual

Haiku 5.5 can report a code change as done without a check at `low` and `medium` effort, and Sonnet 5.5 at `low`. Their guides ask for a real check, and say that a syntax-only check or a command that failed to start does not count. [verified]

The Opus 5 guide says to remove lines such as "include a final verification step" and "use a subagent to verify", because they cause extra work and improve nothing. [verified] That this also holds for Opus 5.5 and 5.6 is [inferred]. A separate review of finished work that you ask for on purpose is different: see `tool_usage` in [The tags](#the-tags).

When the check must run every time, use a Stop hook in Claude Code. Exit code 2 sends Claude back to work. [verified]

## Runs that nobody watches

| Where | What to use |
| --- | --- |
| A session, or the body of a skill or an agent | `/goal` or a Stop hook. Leave out "keep going until it is done": the text also loads where a person is watching, and Claude Code's documentation says such lines cause extra work more often than they fix a stall. [verified] |
| The run's own prompt, for the SDK or `claude -p` | The text from the model's own guide, added from the first request. Keep your own confirmation step for risky actions. Limit `claude -p` with `--max-turns` or `--max-budget-usd`. [verified] |

## Text for one observed habit

Add one of these when you see the habit, and not before. Take the wording from the guide, so that no copy gets old here. All of them are [verified] in the guide named.

Moving a prompt to Opus 5.6 needs no rewrite: its guide says to keep Opus 5.5 prompts and change only what you see go wrong. It also says that its texts are for applications that call the API directly, so do not add them to Claude Code itself. The Sonnet 5.6 guide says to run the existing prompts first. [verified]

| Habit | Model | What the guide offers |
| --- | --- | --- |
| Adds tests, documents or files nobody asked for | [Sonnet 5.5][sonnet], [Haiku 5.5][haiku] | "Stop and report when the work is done and checked" |
| Starts its own review rounds at `xhigh` or `max` | [Sonnet 5.5][sonnet] | No extra rounds and no reviewer subagents unless asked |
| Starts to build when asked for ideas or a plan | [Sonnet 5.5][sonnet] | Give the ideas and stop |
| Stops before the work is done, in an SDK run | [Fable 5.2][fable], [Opus 5.5][opus], [Sonnet 5.5][sonnet], [Haiku 5.5][haiku] | Text on which stops to avoid and which to keep |
| Answers from training when a search is needed | [Haiku 5.5][haiku], [Sonnet 5.5][sonnet] | Today's date, and what may have changed. No blanket "always search" |
| Writes dense final reports | [Fable 5.2][fable] | Text for a reader who has not seen the work. Remove hard limits on sentence length first |
| Adds to duplicated code where you want it restructured | [Fable 5.2][fable] | A sentence that says the model owns the code. It also brings changes nobody asked for |
| Follows instructions inside pasted text | [Opus 5.5][opus] | Tags with a random id around the pasted block, and a policy line |
| Looks silent in a long run | [Fable 5.2][fable], [Opus 5.5][opus], [Sonnet 5.5][sonnet] | Show the progress updates in the client first, then ask for them |
| Skips a search through the sources on a loosely specified task across several connected apps | [Opus 5.5][opus] | Explore broadly before the first action |
| Falls back on a default style in frontend work | [Opus 5.5][opus] | Name the patterns to avoid |
| Reads more than the task needs, outside coding | [Opus 5.6][opus56] | Narrow searches and small tool outputs. Not recommended for coding |
| Calls tools before it says what it plans | [Opus 5.6][opus56], [Sonnet 5.6][sonnet56] | The plan in a sentence or two, then short updates |
| Asks for permission too often, or stops out of caution | [Opus 5.6][opus56] | Text on when to continue and when to ask. It also made the model follow some instructions less, so test the cases where it must stop |
| Takes long over tests, builds and scripts | [Opus 5.6][opus56] | A reminder after a slow command, which works better than a line in the system prompt |
| Asks too many questions | [Sonnet 5.6][sonnet56] | Finish the task and say what was chosen. It guesses more often, and can add edits nobody asked for |
| Makes changes or sends messages nobody asked for | [Sonnet 5.6][sonnet56] | The smallest change that does what was asked. It helped less on coding |
| Searches the web for too long | [Sonnet 5.6][sonnet56] | A few searches at a time, or a lower effort level |
| Leaves important details out of the final report | [Sonnet 5.6][sonnet56] | Name every change, failure, assumption and unchecked item |
| Applies an old formatting rule more widely than you meant | [Sonnet 5.6][sonnet56] | No text to add. Review the formatting rules you already have |

## Which model to write for

Write for the smallest model that will run the prompt. [inferred] Text that is concrete enough for Haiku 5.5 rarely hurts a larger model, with two exceptions: write a check and not a ritual, and give a scope and a reason instead of a bare "never". A technique that Anthropic measured on one model should be tested before it is used on another. [verified]

The models, their prices and their effort defaults change often, so they are not on this page. They are in [Claude models and the instructions written for them](../knowledge/wiki/claude-models-for-instructions.md), where each claim has a source and the page has a review date.

## What is unverified

- **Whether `@path` inside a `SKILL.md` loads the file.** The skills page lists `@` file references among the features that skills from an MCP server lack, which suggests that local skills have them. [inferred] Use a Markdown link until a test shows it.
- **Whether a named check costs the largest models anything.** Claude Code's documentation calls reminders to test usually unnecessary for Fable models, see [the same point on the wiki page](../knowledge/wiki/claude-models-for-instructions.md#what-is-unverified). A brief keeps the check, because it also asks for the evidence.
- **Whether tags do better than Markdown headings in a brief or a skill.** Anthropic's engineering post offers both and says that the exact format matters less as models improve. No prompt was compared here.

## Sources

Read on 2026-12-15 (tracker: M3L-342), except the guides for [Opus 5.6][opus56] and [Sonnet 5.6][sonnet56], which were added and read on 2026-12-29 (tracker: M3L-409).

- [Prompting best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices), with the section on XML tags
- [Prompting Claude Fable 5.2][fable], [Opus 5.5][opus], [Opus 5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5), [Sonnet 5.5][sonnet] and [Haiku 5.5][haiku]
- [Agent Skills best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices)
- Claude Code: [best practices](https://code.claude.com/docs/en/best-practices), [skills](https://code.claude.com/docs/en/skills), [subagents](https://code.claude.com/docs/en/sub-agents), [headless](https://code.claude.com/docs/en/headless), [goal](https://code.claude.com/docs/en/goal), [large codebases](https://code.claude.com/docs/en/large-codebases), [context window](https://code.claude.com/docs/en/context-window) and [model configuration](https://code.claude.com/docs/en/model-config)
- [Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)

[fable]: https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2
[opus]: https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-5
[sonnet]: https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-5
[haiku]: https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-haiku-5-5
[opus56]: https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6
[sonnet56]: https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-6
