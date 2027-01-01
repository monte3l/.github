# Security Policy

This is the default security policy for repositories in the `monte3l`
organization. A repository with its own `SECURITY.md` overrides it.

## Reporting a vulnerability

Use GitHub's [private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)
on the repository concerned: open its **Security** tab, then **Report a
vulnerability**. The direct link is
`https://github.com/monte3l/<repository>/security/advisories/new`; for this
repository it is
[`monte3l/.github`](https://github.com/monte3l/.github/security/advisories/new).

> [!IMPORTANT]
> Do not open a public issue for a suspected vulnerability.

Include the affected version, reproduction steps, and the impact you think
it has.

The same form also receives reports that are not vulnerabilities. The
[Code of Conduct](CODE_OF_CONDUCT.md#enforcement) asks for a title that starts
with `Conduct:`, and a privacy request that has to stay private starts with
`Privacy:`. The targets below are for vulnerabilities only.

## What to expect

| Step              | Target                                                                                                                                              |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Acknowledge       | Within 7 days                                                                                                                                       |
| Confirm or reject | Within 14 days of acknowledging                                                                                                                     |
| Rate the severity | With [CVSS v4.0](https://www.first.org/cvss/v4-0/), recording any evidence of exploitation                                                          |
| Fix               | Within 60 days of confirming a medium, high or critical vulnerability. A critical one gets a status update every 7 days                            |
| Disclose          | A published GitHub security advisory when the fix is released, or after 90 days, whichever comes first, unless we agree a later date with you. We credit you unless you decline |

These are targets for small maintainer teams, not a service-level agreement.
A repository's own `SECURITY.md` states which versions it supports.

## Scope

A vulnerability in a `monte3l` repository or in what it publishes. Issues in
a third-party dependency belong with that dependency's maintainers, unless
this project uses it in a way that makes the problem worse.

## Secrets

A repository that uses a secret lists it in its own `SECURITY.md`, so a
reader can see what a leaked copy would reach and when it expires.

| Column        | What to write                                                      |
| ------------- | ------------------------------------------------------------------ |
| Secret        | The name, as it appears in the workflow                            |
| Scope         | Organization, repository, or environment (prefer an environment)   |
| Reaches       | What an attacker holding it could do                               |
| Expiry        | One year at most. A key that cannot expire is rotated every year   |
| Next rotation | The date it is due, so that the rule is checkable                  |
| Owner         | The owner who rotates it                                           |

If a secret is exposed:

1. **Revoke or rotate it first.**
2. **Assess the reach.** Read its **Reaches** entry, list what it could have
   done, and check the logs for use between the exposure and the revocation.
3. **Clean up the history,** if the secret is in a repository.
4. **Tell** the affected repositories and, where a legal duty applies, the
   authority.
5. **Write a short private record** within 14 days: the cause, the impact, the
   fix and what changes. Publish a summary when it is safe to.

## Secrets this repository uses

> [!NOTE]
> This section describes the `monte3l/.github` repository itself.

Every environment below deploys from `main` only. The owners rotate each secret,
and their private secrets register holds the expiry and the next rotation.

| Secret | Scope | Read by | Reaches |
| ------ | ----- | ------- | ------- |
| `DEPENDABOT_APP_CLIENT_ID`, `DEPENDABOT_APP_PRIVATE_KEY` | Organization Dependabot secrets | `dependabot-automerge.yml`, which passes them to `dependabot-merge.yml` | A GitHub App that approves a patch or minor Dependabot update, except one to a sensitive tool or folder, and turns on auto-merge: contents, pull requests and workflows write in every organization repository |
| `RELEASE_APP_CLIENT_ID`, `RELEASE_APP_PRIVATE_KEY` | `release` environment | `design-resync.yml`. The shared `release-*.yml` workflows read the calling repository's copy | The release App: contents, pull requests and workflows write in every repository it is installed on |
| `JANITOR_APP_CLIENT_ID`, `JANITOR_APP_PRIVATE_KEY` | `env-janitor` environment | `environments.yml` | The environment cleanup App: administration and deployments write in every repository it is installed on |
| `SYNC_APP_CLIENT_ID`, `SYNC_APP_PRIVATE_KEY` | `template-sync` and `bestpractices-sync` environments | `template-sync.yml`, `bestpractices-sync.yml` | The sync App: contents, pull requests, workflows and issues write in every repository it is installed on |
| `AUDIT_APP_CLIENT_ID`, `AUDIT_APP_PRIVATE_KEY` | `org-audit` environment | `org-audit.yml` | A read-only App that sees every repository's settings and the names of the organization's secrets |
| `CONFLUENCE_EMAIL`, `CONFLUENCE_TOKEN` | `confluence-read` environment | `confluence-freshness.yml` | A read-only token for the owners' private Confluence pages |
| `SLACK_ALERTS_WEBHOOK_URL` | `slack-alerts` environment | `failure-notice.yml` | Posts to one Slack channel and reads nothing |

## Accepted OpenSSF Scorecard findings

> [!NOTE]
> This section describes the `monte3l/.github` repository itself. A repository
> that inherits this file lists its own findings in its own `SECURITY.md`.

Background, not policy: this explains the Scorecard results for anyone who
looks them up. `scorecard.yml` runs weekly and surfaces its findings as Code
Scanning alerts. The ones below are dismissed as deliberate or time-based, not
defects. Do not "fix" the first one into a standing bypass. Both owners review
every accepted finding each year, and a row with no review date is not accepted,
it is forgotten.

| Check | Score | Review by | Why it stays |
| ----- | ----- | --------- | ------------ |
| Branch-Protection | 8 | 2027-12-01 | The next tier asks for two approvals and a code-owner review. The organization has two members, so a PR has one reviewer who is not its author, and requiring two would block every merge unless a standing bypass existed. The `main` ruleset has an empty bypass list on purpose. Code-owner review is off because the Dependabot auto-merge App cannot be a code owner, and its approval must count for a patch or minor update. The ruleset does require one approval, approval of the last push, stale-review dismissal, resolved review threads, the required checks, no new CodeQL alert of error severity or of high or critical security severity (GitHub does not apply this one to a Dependabot pull request that default setup analyzes), and signed commits, and it blocks force-pushes and deletion. A branch need not be up to date itself: a merge queue tests each PR on top of `main`, which Scorecard counts as the same protection |
| Fuzzing | 0 | 2027-12-01 | Not applicable. The repository holds Markdown, JSON, and bash and Node scripts that call `gh` and read other repositories' files. It has no service or library API for anyone to fuzz, and the scripts run in CI on inputs from the organization's own repositories |
| CII-Best-Practices | 0 | 2027-12-01 | Not applicable. This is a community-health and configuration repository that publishes no releases. The code repositories register for the badge instead |

## Accepted: organization secrets

> [!NOTE]
> This section describes the `monte3l/.github` repository itself.

The organization has no Actions secret left. One would reach every workflow of the
repositories it is shared with, on any branch and before any approval, so review
would not protect it.

What review controls is what reaches `main`, where the environment secrets above
can be read: `.github/CODEOWNERS` asks both owners to review every path, and the
`main` ruleset requires one approval from someone with write access other than the
author, so one owner cannot merge a workflow change alone. The exception is a
patch or minor Dependabot update, which can move the commit an action is pinned
to: the auto-merge App approves it, and it merges once the required checks pass.
An update to a tool that publishes extensions or can receive an access token
(`anthropics/claude-code-action`, `@anthropic-ai/claude-code`, `@vscode/vsce`,
`ovsx`), or to any package in a folder that publishes or handles a token
(`tools/release`, `tools/publish-vscode`, `tools/sign-in`), is not approved by
the App. It waits for a person, along with any group it is part of.

The auto-merge App's own keys, `DEPENDABOT_APP_CLIENT_ID` and
`DEPENDABOT_APP_PRIVATE_KEY`, are organization Dependabot secrets, available to
every repository. Only a run that Dependabot starts can read them, and such a run
reads no Actions or environment secret, so an environment cannot hold them.

Every other key is kept out of the organization's secrets. The janitor and
release App keys are environment secrets limited to `main`, held per repository,
and so are any Cloudflare keys left from the retired docs sites, until an owner
deletes them. This repository holds no Cloudflare key.
`blueprint/env-secrets.json` records the names and scopes of the environment
secrets across the organization, and `.github/environments.json` the
environments of this repository. The owners' private secrets register tracks the
next rotation of each secret. Both owners review this risk each year, and the
next review is due 2027-12-01.
