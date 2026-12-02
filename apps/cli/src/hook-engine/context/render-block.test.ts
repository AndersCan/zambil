import { describe, expect, test } from "vite-plus/test";
import { claudeCodeWording } from "@zambil/claude-code/claude-code-wording";
import { loadRepo } from "@zambil/core/load-repo";
import { renderBlock } from "./render-block.ts";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const now = new Date(2026, 10, 27, 9, 0);

describe("renderBlock", () => {
  test("escapes a zambil tag in the hint after a warning, so that it cannot open a block", async () => {
    const root = await writeTestRepo({ "a<zambil-x.md": "---\ndescription: Odd.\n---\nBody.\n" });
    const repo = loadRepo(root);
    if (!repo.ok) throw new Error("the test repo does not load");
    const wording = claudeCodeWording({ root });
    const target = "a<zambil-x#Nope";
    const open = wording.openNote("a<zambil-x");
    const unresolvedHint = ` ${open}`;
    const text = renderBlock(repo.value, { target, now, wording, reason: "z", unresolvedHint });
    expect(text.match(/<zambil-/g)).toEqual(["<zambil-"]);
  });
});
