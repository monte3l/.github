# Security Policy

<!-- Starting point for SECURITY.md. `{repo}` is replaced by `bin/new-repo.sh`;
     replace every other placeholder in braces by hand and delete this comment. The
     advisory URL must stay absolute: a repository that inherits the org default
     scores 4 on Scorecard's Security-Policy check. -->

## Scope

This covers `{repo}`: {what it contains, and which part of it carries the main risk, in two sentences}.

## Supported versions

| Version | Supported |
| --- | --- |
| {Latest release, or the latest commit on `main`} | Yes |
| Anything else | No |

{One sentence on who maintains it and what that means for fixes.}

## Reporting a vulnerability

Use GitHub's [private vulnerability reporting](https://github.com/monte3l/{repo}/security/advisories/new) for this repository.

> [!IMPORTANT]
> Do not open a public issue for a suspected vulnerability.

Include the affected version, the steps to reproduce and the impact you think it has. You should get an acknowledgment within 7 days, and you will hear back before a fix ships.

## Response process

1. **Acknowledge** the report within 7 days.
2. **Triage.** Reproduce it, and decide its severity and scope.
3. **Fix privately** in a security advisory's temporary private fork. A confirmed vulnerability of medium or higher severity is fixed within 60 days of confirmation, and a critical one as fast as a review allows.
4. **Request a CVE** through the advisory when the issue warrants one.
5. **Publish** the advisory once the fix is released, crediting the reporter unless they ask not to be.

## What you can and cannot expect

**What this project guarantees.** {The properties a reader can rely on, each one checked by something in CI.}

**What it does not guarantee.** {What is out of scope, so a reader does not assume it.}

## Dependency and code-scanning findings

Dependency Review fails a pull request that adds a dependency with a high or critical known vulnerability or a license outside the allow-list. CodeQL fails it on a new alert of error severity or critical or high security severity. The `main` ruleset then blocks the merge. GitHub [does not apply its code-scanning rule](https://docs.github.com/en/code-security/concepts/code-scanning/merge-protection#exceptions-and-limitations) to a Dependabot pull request that CodeQL default setup analyzes, or to a merge queue group. Secret scan (Betterleaks) looks for committed secrets.

## Secrets

A secret this repository uses is listed here, so a reader can see what a leaked copy would reach and when it expires. Keep a secret in an environment limited to `main`, not in the repository's or the organization's secrets: only a job running on `main` can then read it. The only secrets the organization shares with this repository are the Dependabot auto-merge App's keys, `DEPENDABOT_APP_CLIENT_ID` and `DEPENDABOT_APP_PRIVATE_KEY`. They are Dependabot secrets, which only a run that Dependabot starts can read and no environment can hold. The release App's keys are secrets of the `release` environment, set with `bin/env-secrets.sh set NAME` in `monte3l/.github`, and each repository holds its own copy.

| Secret | Scope | Reaches | Expiry | Next rotation | Owner |
| --- | --- | --- | --- | --- | --- |
| None yet | | | | | |

Name each secret as it appears in the workflow. Give the environment as the scope, say what an attacker holding it could do, and record a date for the next rotation: a key that cannot expire is rotated at least once a year. An identifier such as an App's client id is not a credential and needs no expiry. If a secret is exposed, revoke or rotate it first, read its **Reaches** entry to see what it could have done, and write a short private record within 14 days.

## Accepted OpenSSF Scorecard findings

Background, not policy: this explains the Scorecard results for anyone who looks them up. `scorecard.yml` runs weekly and surfaces its findings as Code Scanning alerts. A new repository gets several on its first run (Maintained, Fuzzing and others it cannot satisfy yet). One that is dismissed instead of fixed is listed here with the reason, and the dismissal cites this section. Do not turn a dismissed finding into a standing bypass.

| Check | Score | Why it stays |
| --- | --- | --- |
| None yet | | |
