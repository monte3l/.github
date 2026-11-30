---
url: https://code.claude.com/docs/en/memory
accessed: 2026-11-30
---

# Anthropic guidance on CLAUDE.md

**Source:** https://code.claude.com/docs/en/memory and https://code.claude.com/docs/en/best-practices · **Kind:** vendor · **Accessed:** 2026-11-30

## What it says

- A project `CLAUDE.md` holds what would otherwise be re-explained every session: build and test commands, conventions, layout and "always do X" rules. The memory page says to aim for under 200 lines per file.
- The team-shared file may sit at `./CLAUDE.md` or `./.claude/CLAUDE.md`. Personal notes go in `CLAUDE.local.md`, kept out of git.
- `@path` imports are resolved relative to the importing file, up to four hops deep, and do not reduce the context cost.
- Larger projects split topics into `.claude/rules/`, and multi-step procedures belong in a skill. Both pages say a `CLAUDE.md` is context, not enforced configuration: a rule with no exceptions belongs in a hook.
- The best-practices page gives the test for what to include: write down only what Claude cannot find by reading the repo. The most useful line is the command that runs the checks. `/init` generates a starting version, and the work after it is mostly removing lines.
- HTML comments in a `CLAUDE.md` are stripped before it is injected, so they can hold notes to maintainers at no context cost.

## Quotes

> "target under 200 lines per CLAUDE.md file"

## Caveats

- Read on 2026-11-30 through a fetch agent, not by hand. The agent reported that its own summary of the later part of the memory page was unreliable and re-read the text verbatim for imports, `/init` and the instruction advice. The best-practices table of "what you can stop doing" was not read verbatim and is not used here.
- Vendor documentation of a product that changes. The 200-line figure is advice, not a limit the tool enforces.
