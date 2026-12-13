#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

/**
 * Lists the workflow runs across the organization that wait on a deployment review, and marks the ones a
 * newer run of the same workflow and environment has superseded. The rules are in
 * `bin/lib/waiting-deployments.mjs`; `.github/workflows/waiting-deployments.yml` runs it hourly.
 *
 *   node bin/waiting-deployments.mjs [--owner OWNER] [--now ISO-TIME] [--summary FILE] [--slack FILE] [--key-file FILE] [--outputs FILE]
 *   node bin/waiting-deployments.mjs --post FILE [--outputs FILE]
 *
 * READ-ONLY on GitHub: it reads the public repositories of OWNER, their waiting runs and each run's pending
 * deployments with the token in GH_TOKEN. The first form appends a counts-only summary to FILE under
 * --summary, writes the Slack message as JSON under --slack, the list's fingerprint under --key-file and
 * `fingerprint` and `count` under --outputs. The second form posts a saved message to SLACK_WEBHOOK_URL and
 * writes `posted`. Stdout holds counts only, because the job log of this repository is public.
 *
 * Exit codes: 0 done (a waiting run is not a failure), 2 usage, 3 an API call or the post failed.
 */
import process from "node:process";
import { main } from "./lib/waiting-deployments.mjs";

process.exitCode = await main(process.argv.slice(2));
