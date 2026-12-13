// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// bin/doc-parity.mjs, the project table: blueprint/projects.json against profile/README.md. A project with a
// docs site links it after its description; one without (this repository, since tracker M3L-298) has no `site`
// and its row ends at the description's full stop.
import assert from "node:assert/strict";
import { test } from "node:test";
import { descriptionProblems, profileRows, projectProblems } from "../bin/doc-parity.mjs";

const org = { description: "The org" };
const profile = [
  "# monte3l",
  "",
  "The org.",
  "",
  "| [a](https://github.com/monte3l/a) | Does a. Docs at [a.monte3l.com](https://a.monte3l.com). |",
  "| [b](https://github.com/monte3l/b) | Does b. |",
  "",
].join("\n");
const projects = [
  { repo: "a", site: "https://a.monte3l.com", card: "Does a", description: "Does a", topics: ["a"] },
  { repo: "b", card: "Does b", description: "Does b", topics: ["b"] },
];

test("a project without a site needs no link, and one with a site still does", () => {
  assert.deepEqual(projectProblems(projects, profileRows(profile)), []);
  const moved = [{ ...projects[0], site: "https://elsewhere.monte3l.com" }, projects[1]];
  assert.deepEqual(projectProblems(moved, profileRows(profile)), [
    "profile/README.md: the a row does not link its site https://elsewhere.monte3l.com",
  ]);
});

test("a row carries its description, then the site link or the end of the cell", () => {
  assert.deepEqual(descriptionProblems(projects, org, profile), []);
  const stale = profile.replace("| Does b. |", "| Does b. Docs at [b.monte3l.com](https://b.monte3l.com). |");
  assert.deepEqual(descriptionProblems(projects, org, stale), [
    "profile/README.md: the b row does not carry its description from blueprint/projects.json",
  ]);
});
