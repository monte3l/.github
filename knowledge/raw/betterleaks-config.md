---
url: https://github.com/betterleaks/betterleaks/blob/main/docs/config.md
accessed: 2026-12-03
---

# Betterleaks: configuration reference (extend)

**Source:** https://github.com/betterleaks/betterleaks/blob/main/docs/config.md · **Kind:** primary · **Accessed:** 2026-12-03

## What it says

- A config can inherit through an `[extend]` table. `useDefault` inherits the built-in configuration and is `false` by default. `disabledRules` lists rule IDs to remove from the inherited set.
- `path` and `useDefault = true` are mutually exclusive. A remote `extend.url` is not supported.
- Inheritance can chain, but a deeper chain or a cycle returns an error.
- When a config extends another, their global `prefilter` and `filter` expressions are additive.

## Caveats

- Only the passages that match `extend`, `useDefault` and `disabledRules` were read, on 2026-12-03. The rest of the page (the expression language, filtering and validation) was not read.
- Nothing was run. That a config holding only `[extend]` and `useDefault = true` loads under a v2 release was not tested here.
