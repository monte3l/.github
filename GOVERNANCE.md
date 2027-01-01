# Governance

**In short:** two people own the `monte3l` organization and every repository in it. A change to a shared default needs both of them. If they disagree, it does not merge. This document says who decides what, how an emergency change is made and recorded, who may get access, and where to take a conduct or security concern.

This is the organization-wide document. GitHub does not give a repository this file automatically, so each repository keeps its own `GOVERNANCE.md` that links here and states what is particular to it. A repository's file may tighten these rules but never loosen them.

## Roles

| Role | Held by | Responsibilities |
| ---- | ------- | ---------------- |
| **Owner** | [Enrico Lionello](https://github.com/enri3l) (`enri3l`) and [Giulia Montevecchi](https://github.com/giulmonte) (`giulmonte`) | Hold admin on every repository and ownership of the organization. Decide changes to shared defaults together. Are the security contacts |
| **Repository maintainer** | One owner per repository, named in that repository's `GOVERNANCE.md` | Triages issues, makes repository-local decisions and records them |
| **Code owner** | Both owners, for every path (`.github/CODEOWNERS`) | Are asked to review every pull request. The `main` ruleset requires one approval from someone with write access who is not the author, so an owner's pull request needs the other owner. A patch or minor Dependabot update is approved by the auto-merge App instead, unless it updates a [sensitive tool or folder](blueprint/README.md#dependabot-auto-merge) |
| **Contributor** | Anyone | Follows [`CONTRIBUTING.md`](CONTRIBUTING.md). Issues and Discussions are the way in, and some repositories accept pull requests from collaborators only |

## Decisions

| Kind of decision | Who decides | How it is recorded |
| ---------------- | ----------- | ------------------ |
| A shared default: the files in this repository that other repositories inherit, the `main` ruleset, the required checks, the baseline, the scope of a secret | **Both owners.** If they disagree, the change does not merge | The pull request, which carries the reasoning. A decision that shapes the project is also a decision record in the owners' private Confluence space, and the pull request names it by number. Public research behind a default is a page of the `knowledge/` wiki |
| A repository-local matter | That repository's maintainer | The pull request, or a decision record in the owners' private Confluence space that the pull request names by number |
| A security finding | Both owners, as the security contacts | [`SECURITY.md`](SECURITY.md), and a GitHub security advisory |
| A conduct report | Both owners, except that an owner named in a report takes no part. A report about an owner goes to GitHub Support: see the [Code of Conduct](CODE_OF_CONDUCT.md#enforcement) | Not recorded anywhere else. A report stays in the private report, and the owners remove what they can 12 months after the case closes |
| A change to this document | Both owners | The pull request |

Decision records are not kept in the repositories. The owners edit them in Confluence directly, without a pull request, and the page history records each change.

A person who disagrees with a decision can reopen it in the issue or Discussion where it was made.

## Emergency changes

The `main` ruleset has an empty bypass list on purpose, so nobody can skip a review. If one owner is unavailable, the other cannot approve their own pull request. **One owner may switch a repository's ruleset to `disabled` and back, alone, in these cases only:**

- **A security fix must ship** and the other owner cannot approve it in time.
- **A required check is broken for everyone** and blocks every merge, including its own repair.
- **An account, token or signing key is compromised**, and the fix needs a change the ruleset would block.

It is never for convenience, or to merge something the other owner declined.

| Step | When |
| ---- | ---- |
| The owner who acts tells the other owner | At once, by any channel |
| The ruleset is switched back on | Within **24 hours** |
| The owner records what was done, why and for how long | Within **24 hours**, in the owners' private records, and in the pull request if there was one |
| The other owner confirms the ruleset is on | Within one business day |
| An owner confirms it again | In the next admin check, which the owners run every month |

## Access

Access covers membership of the organization, a repository role, an environment reviewer, a GitHub App installation, and any credential.

- **Two-factor authentication is required** for every account with write access: an authenticator app, a passkey or a hardware key. SMS alone is not accepted. This is the rule, and an owner checks the organization's setting for it every quarter.
- **Granting.** Only an owner grants access, and the other owner agrees first. Access starts at `triage`, moves to `write` after accepted contributions, and to `admin` or ownership only for a co-maintainer. Write access counts as access to secrets, because a workflow run from a branch can reach the organization's and the repository's Actions secrets. It cannot reach a secret of an environment limited to `main`.
- **Review.** Access is reviewed every year, and at once when a role changes. A collaborator inactive for 12 months is reduced to `triage` or removed.
- **Leaving.** When someone leaves or loses a role, an owner works through a private checklist that covers the organization, repositories, environments, Apps, secrets, signing keys, `CODEOWNERS` entries and their copy of the emergency kit. The secrets they could read are rotated.
- **Credentials** are never shared in a message or a file.

## Continuity

If one owner becomes unavailable, the other must still be able to triage, merge and respond to a report within about a week. Both owners hold GitHub administration independently, and the `main` ruleset requires signed commits without naming a key, so a lost key blocks commits only until its owner configures a new one. Each owner keeps an emergency access kit for their own accounts. It and its executor are kept private, because naming a person or storing a secret in a public repository would defeat the purpose.

## Releases

A release is a normal change with a gate. An owner other than its author approves the release pull request, and where a registry is involved the release runs through a protected environment. Each repository states in its `SECURITY.md` how to verify a release and whether its tags are signed.

## Where to take a concern

| Concern | Go to |
| ------- | ----- |
| A suspected vulnerability | [`SECURITY.md`](SECURITY.md), through private vulnerability reporting. Never a public issue |
| Behaviour that breaks the Code of Conduct | [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md#enforcement) |
| A bug, a gap or a request | An issue or a Discussion, as in [`CONTRIBUTING.md`](CONTRIBUTING.md) |
