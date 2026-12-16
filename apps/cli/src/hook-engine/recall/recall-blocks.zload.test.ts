import { describe, expect, test } from "vite-plus/test";
import { agentWording } from "../context/agent-wording.ts";
import { recallBlocks } from "./recall-blocks.ts";
import { loadRepo } from "@zambil/core/load-repo";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";

const now = new Date(2026, 10, 27, 9, 0);

describe("recallBlocks z:<name> pointer", () => {
  test("a z:<name> over the budget is offered with an instruction to load it now", () => {
    const root = "/repo";
    const body = "Line of text for the big note.\n".repeat(300);
    const repo = loadRepo(root, {
      files: memoryRepoFiles(root, {
        "big.md": `---\ndescription: The big note.\n---\n# Body\n${body}`,
      }),
    });
    if (!repo.ok) throw new Error("no repo");
    const blocks = recallBlocks(repo.value, {
      prompt: "please z:big",
      now,
      wording: agentWording({ root }),
      findMore: "Run `zambil list` to see every note.",
    });
    expect(blocks).toHaveLength(1);
    const pointer = blocks[0]?.pointer ?? "";
    expect({
      reason: pointer.includes('reason="z"'),
      load: pointer.includes("load="),
      instructs: pointer.includes("Run the load command now"),
    }).toEqual({ reason: true, load: true, instructs: true });
  });

  test("a small z:<name> keeps its full body in the block text", () => {
    const root = "/repo";
    const repo = loadRepo(root, {
      files: memoryRepoFiles(root, {
        "small.md": "---\ndescription: The small note.\n---\n# Body\nSmall full body here.\n",
      }),
    });
    if (!repo.ok) throw new Error("no repo");
    const blocks = recallBlocks(repo.value, {
      prompt: "please z:small",
      now,
      wording: agentWording({ root }),
      findMore: "Run `zambil list` to see every note.",
    });
    expect(blocks).toHaveLength(1);
    expect({ full: blocks[0]?.text.includes("Small full body here.") }).toEqual({ full: true });
  });
});
