// SPDX-FileCopyrightText: Copyright (c) 2026 Enrico Lionello (enri3l) and Giulia Montevecchi (giulmonte), monte3l
// SPDX-License-Identifier: MIT

// The public intake: the issue forms and the labels that blueprint/tracking.md names. The forms once
// carried `projects: ["monte3l/5"]`, a hard-coded org Project, while the policy treated its number as a
// variable. Nothing read either, so they could drift without a failing check.
// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const root = path.join(import.meta.dirname, "..");
const read = (...parts) => readFileSync(path.join(root, ...parts), "utf8");
const formsDir = path.join(root, ".github", "ISSUE_TEMPLATE");
const forms = readdirSync(formsDir).filter((name) => name.endsWith(".yml") && name !== "config.yml");
const types = JSON.parse(read("blueprint", "issue-types.json")).types.map((type) => type.name);
const labels = JSON.parse(read("blueprint", "labels.json")).map((label) => label.name);

test("there are issue forms to check", () => {
  assert.ok(forms.length >= 3, forms.join(" "));
});

test("no issue form names an org Project", () => {
  for (const form of forms) {
    const text = read(".github", "ISSUE_TEMPLATE", form);
    assert.ok(!/^projects:/m.test(text), `${form} hard-codes a Project: the sync adds issues, not the form`);
  }
});

test("every issue form sets one of the org issue types", () => {
  for (const form of forms) {
    const type = /^type:\s*(\S+)\s*$/m.exec(read(".github", "ISSUE_TEMPLATE", form))?.[1];
    assert.ok(types.includes(type), `${form} has type ${type}, which blueprint/issue-types.json does not list`);
  }
});

test("every label a form sets exists in blueprint/labels.json", () => {
  for (const form of forms) {
    const line = /^labels:\s*\[(.*)\]\s*$/m.exec(read(".github", "ISSUE_TEMPLATE", form))?.[1];
    for (const label of (line ?? "").split(",").map((l) => l.trim().replace(/^"|"$/g, "")).filter(Boolean)) {
      assert.ok(labels.includes(label), `${form} sets ${label}, which blueprint/labels.json does not define`);
    }
  }
});

test("the label that triage sets in tracking.md exists in blueprint/labels.json", () => {
  assert.ok(read("blueprint", "tracking.md").includes("`accepted`"), "tracking.md no longer names the accepted label");
  assert.ok(labels.includes("accepted"), "blueprint/labels.json has no accepted label");
});
