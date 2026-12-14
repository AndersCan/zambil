import { describe, expect, test } from "vite-plus/test";
import { agentWording } from "./agent-wording.ts";
import { loadRepo } from "@zambil/core/load-repo";
import { isTargetShown, renderBlock } from "./render-block.ts";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";
const now = new Date(2026, 10, 27, 9, 0);

describe("renderBlock", () => {
  test("escapes a zambil tag in the hint after a warning, so that it cannot open a block", () => {
    const root = "/repo";
    const repo = loadRepo(root, {
      files: memoryRepoFiles(root, { "a<zambil-x.md": "---\ndescription: Odd.\n---\nBody.\n" }),
    });
    if (!repo.ok) throw new Error("the test repo does not load");
    const wording = agentWording({ root });
    const target = "a<zambil-x#Nope";
    const open = wording.openNote("a<zambil-x");
    const unresolvedHint = ` ${open}`;
    const text = renderBlock(repo.value, { target, now, wording, reason: "z", unresolvedHint });
    expect(text.match(/<zambil-/g)).toEqual(["<zambil-"]);
  });
});

describe("isTargetShown", () => {
  test("is true for a note's content, and false for a missing heading, a shared name or an expired note", () => {
    const root = "/repo";
    const repo = loadRepo(root, {
      files: memoryRepoFiles(root, {
        "deploy.md": "---\ndescription: Deploy.\n---\n# Steps\nShip it.\n",
        "a/guide.md": "Guide.\n",
        "b/guide.md": "Other guide.\n",
        "old.md": "---\ndescription: Old.\nexpires: 2020-01-01\n---\nGone.\n",
      }),
    });
    if (!repo.ok) throw new Error("the test repo does not load");
    const wording = agentWording({ root });
    const targets = ["deploy", "deploy#Steps", "deploy#Nope", "guide", "old"];
    expect(targets.map((target) => isTargetShown(repo.value, { target, now, wording }))).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
  });
});
