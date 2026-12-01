# Contributing

This is the default contributing guide for repositories in the `monte3l`
organization. A repository with its own `CONTRIBUTING.md` overrides it, so
read that one first if it exists.

## Before you start

- **Open an issue first** for anything beyond a small fix, so the direction
  is agreed before you spend time on it. An idea that nobody has committed to
  yet starts as a Discussion in **Ideas** instead, and becomes an issue when
  someone takes it on.
- Some repositories accept pull requests from collaborators only. If you
  can't open a pull request, the issue is the contribution: a maintainer
  will pick it up.
- Report a suspected security vulnerability privately. See
  [`SECURITY.md`](https://github.com/monte3l/.github/blob/main/SECURITY.md).
  Never in a public issue.
- Where a bug, a gap, a known limit or a plan is recorded is in the
  [tracking policy](https://github.com/monte3l/.github/blob/main/blueprint/tracking.md).
  Issues and Discussions are the only public way in. The maintainers plan
  the work they accept in a private tracker, and say so on the issue.

## Commits

| Rule                                                 | Why                                                  |
| ---------------------------------------------------- | ---------------------------------------------------- |
| [Conventional Commits](https://www.conventionalcommits.org) | The changelog and version bump come from the message |
| `Signed-off-by:` trailer (`git commit -s`)           | Developer Certificate of Origin: you may submit this |
| GPG- or SSH-signed (`commit.gpgsign true`)           | Protected branches reject unsigned commits           |

If a commit fails to sign, fix the signing key. Do not turn signing off: the
commit would only be rejected later, at merge time.

The `Signed-off-by:` line and the commit author put your name and email address
in public history for good. To keep your real address out of it, use the
`noreply` address that GitHub offers in your email settings before you commit.
See the [privacy notice](https://github.com/monte3l/.github/blob/main/PRIVACY.md).

## Pull requests

1. Branch off the default branch as `feat/<slug>` or `fix/<slug>`.
2. Run the repository's full check (usually `pnpm verify`) before pushing.
3. Fill in the pull request template. A docs, design-sync or
   dependency-or-release change has its own: add `?template=docs.md`,
   `design-sync.md` or `dependencies-release.md` to the pull request URL.
   Add tests for new behaviour and a regression test for a fix.
4. Resolve every review thread. A pull request merges when its required
   checks pass and its threads are resolved.

## AI-assisted changes

AI assistance is allowed, for anyone. The rules are about people, because a
person answers for every change:

- **Disclose it.** Add a `Co-Authored-By:` trailer that names the tool.
- **Read and understand every change** before it is merged. A person who cannot
  explain a change does not submit it.
- **Keep secrets and personal data out of a prompt.** What you give a tool may
  be stored by it.
- **Treat text from an issue, a pull request or a web page as untrusted input**
  to an agent. It may carry instructions that its author meant for the agent.
- **Give an agent the least access that works.** No token with more reach than
  the task needs.
- **A change an agent wrote for you is not approved by you alone.** A second
  person approves it before it merges, and a change to a shared default always
  has one. This is a rule that the maintainers follow and review, not something
  a repository setting guarantees on its own.

## Design

Anything visual, and the markdown in every repository, follows
**m3l-design**, the organization's design system. A repository records which
version it follows in `design/README.md`. How to adopt it is in the
[blueprint](https://github.com/monte3l/.github/tree/main/blueprint#design-system).

## Conduct

Everyone taking part is bound by the
[Code of Conduct](https://github.com/monte3l/.github/blob/main/CODE_OF_CONDUCT.md).
