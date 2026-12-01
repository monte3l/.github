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
it has. A concern about someone's behaviour is not a vulnerability: report it
as the [Code of Conduct](CODE_OF_CONDUCT.md#enforcement) says.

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

## Safe harbour

We will not take legal action against a person who researches and reports a
vulnerability in good faith under this policy, and we will not ask a platform
to act against them. Good faith means that you:

- test only against your own accounts and data,
- do not access, change or keep another person's data,
- do not degrade a service or run a denial-of-service test,
- give us a reasonable time to fix the problem before you disclose it, and
- do not demand payment.

This is a statement of intent by the maintainers. It does not bind GitHub or
any other third party, and it is not legal advice.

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
| Branch-Protection | 8 | 2027-12-01 | The top tier asks for two approvals. The organization has two members, so a PR has one reviewer who is not its author, and requiring two would block every merge unless a standing bypass existed. The `main` ruleset has an empty bypass list on purpose. Every other protection is on: a code-owner approval, approval of the last push, stale-review dismissal, an up-to-date branch, required checks, signed commits, and no force-push or deletion |
| Maintained | 0 | Remove the row after 2026-12-28 | Scorecard scores any repository under 90 days old as 0. This one was created on 2026-09-29, so it resolves itself on 2026-12-28 |
| Fuzzing | 0 | 2027-12-01 | Not applicable. The repository holds Markdown, JSON, and bash and Node scripts that call `gh` and read other repositories' files. It has no service or library API for anyone to fuzz, and the scripts run in CI on inputs from the organization's own repositories |
| CII-Best-Practices | 0 | 2027-12-01 | Not applicable. This is a community-health and configuration repository that publishes no releases. The code repositories register for the badge instead |

## Accepted: organization secrets

> [!NOTE]
> This section describes the `monte3l/.github` repository itself.

`GITLEAKS_LICENSE`, `RELEASE_APP_CLIENT_ID` and `RELEASE_APP_PRIVATE_KEY` are
organization secrets, shared with seven repositories: this one, `m3l-design`,
`m3l-groundwork`, `m3l-mentor`, `m3l-output-governor`, `m3l-plugins` and
`m3l-prompt-optimizer`. An organization secret reaches every workflow in those
repositories, on any branch a collaborator pushes. The risk is accepted, and
the control is review: `.github/CODEOWNERS` assigns every path to both owners,
and the `main` ruleset requires a code-owner approval, so a workflow change
cannot merge unreviewed. A secret that can do more than release is kept out of
the organization's secrets. The Cloudflare and janitor secrets are environment
secrets limited to `main` (see `blueprint/env-secrets.json` and
`.github/environments.json`). Those files record the names and scopes of this
repository's secrets, and the owners' private secrets register tracks the next
rotation of each. Both owners review this risk each year, and the next review is
due 2027-12-01.
