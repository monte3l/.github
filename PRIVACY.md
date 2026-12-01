# Privacy

**In short:** most of what the `monte3l` projects hold about you is public by design: your name or username, and your email address if you put it in a commit. This page says what is public, where else personal data goes, how long it is kept, and how to ask us about it.

This is the organization-wide notice. It describes what the projects do, and it is not legal advice.

## Who is responsible

The two owners of the organization, [Enrico Lionello](https://github.com/enri3l) and [Giulia Montevecchi](https://github.com/giulmonte), decide why and how the projects handle personal data. See the [governance document](https://github.com/monte3l/.github/blob/main/GOVERNANCE.md).

## What is public

| Where | What it holds about you | Can it be removed? |
| ----- | ----------------------- | ------------------ |
| **Git history** | The name and email address in each commit you author, and in the `Signed-off-by:` line that the Developer Certificate of Origin requires, with the time of the commit | **No.** A commit is permanent, and cloned copies exist beyond our control. We do not rewrite the history of a shared branch |
| **Issues, pull requests and Discussions** | Your GitHub username, profile picture and everything you write | We can edit or delete a comment where you ask us to. GitHub keeps its own records |
| **Releases and signatures** | The identity that signed a release or a commit | No, for the same reason as the history |
| **The docs sites** (`*.monte3l.com`) | Nothing about you, unless a page credits you by name | Yes, we can remove the credit |

You can keep your real email address out of the history. Turn on **Keep my email addresses private** in your GitHub email settings, and commit with the `ID+username@users.noreply.github.com` address that GitHub shows there. Do that before you commit, because afterwards it is too late.

## Where else personal data goes

| Service | What for | What it holds | How long |
| ------- | -------- | ------------- | -------- |
| **GitHub** | Hosting the code, issues and automation | Everything under "What is public", plus account data that GitHub holds under its own terms | As GitHub keeps it |
| **Cloudflare** | Serving the docs sites | The requests for those pages, which include IP addresses, as any web host sees them, and the error reports that browsers send to it | As Cloudflare keeps its logs |
| **Anthropic** (Claude) | Answering a maintainer who mentions `@claude` in an issue or pull request of a repository that uses the Claude workflow | The text of that issue or pull request, the comments in it, and the usernames in them | As Anthropic keeps it under its terms |
| **Atlassian** (Jira and Confluence) | The owners' private planning | The owners' names and email addresses. When we accept a public issue, its text and the author's GitHub username may be copied into the private tracker | While the work needs it |
| **Slack** | The owners' day-to-day coordination | The owners' names and email addresses, and what they write to each other | Slack's free plan deletes content after one year |
| **Conduct reports** | Handling a report under the [Code of Conduct](CODE_OF_CONDUCT.md#enforcement) | What the reporter and the owners who handle it write, kept in the private report on GitHub and not copied into any other tool | The owners remove what they are able to 12 months after the case closes. GitHub keeps its own records |

Atlassian, Slack and Anthropic process this data for us as service providers. We do not sell personal data, and we do not use it for advertising.

## Why we hold it

To run the projects: to review contributions, to record that you had the right to submit them, to keep the projects secure and to answer you. We hold nothing about you that we do not need for that.

## Asking us

You can ask what we hold about you, ask us to correct it, or ask us to delete it. Open an issue in [`monte3l/.github`](https://github.com/monte3l/.github/issues/new/choose) titled "Privacy request", and say what you want and where it is, without putting private details in it. If you need to say something private, use **Report a vulnerability** in that repository's Security tab with a title that starts with `Privacy:`. Only the owners read it. We answer within a month. We will tell you plainly what we can and cannot remove: a commit in the history stays, and a comment or an entry in our private tools can go.

## Changes to this page

A change to this page goes through a pull request like any other.
