import { describe, expect, test } from "vite-plus/test";
import { answerHook } from "../answer-hook.ts";
import { harness } from "../../harness.ts";
import type { HookInput } from "@zambil/core/harness";
import { hookPayload } from "../hook-payloads.ts";
import { loadRepo } from "@zambil/core/load-repo";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";

const now = new Date(2026, 10, 27, 9, 0);

function inputOf(payload: string): HookInput {
  const request = harness.readInput(payload);
  const input = request.ok && request.value !== undefined ? request.value.input : undefined;
  if (input === undefined) throw new Error("no input");
  return input;
}

describe("recallBlocks usage", () => {
  test("a z:<name>#<missing heading> shows only a warning, so it is not a use of the note", () => {
    const root = "/repo";
    const repo = loadRepo(root, {
      files: memoryRepoFiles(root, {
        "rebase.md": "---\ndescription: How to rebase.\n---\n# Steps\nRun git rebase.\n",
      }),
    });
    if (!repo.ok) throw new Error("no repo");
    const input = inputOf(hookPayload("UserPromptSubmit", { prompt: "z:rebase#Nope" }));
    const answered = answerHook(repo.value, { input, now });
    const context = answered.result.context ?? "";
    expect({
      warns: context.includes('has no heading "Nope"'),
      shows: context.includes("Run git rebase."),
      used: answered.used,
    }).toEqual({ warns: true, shows: false, used: [] });
  });

  test("a z:<name> whose content is shown is a named use of the note", () => {
    const root = "/repo";
    const repo = loadRepo(root, {
      files: memoryRepoFiles(root, {
        "rebase.md": "---\ndescription: How to rebase.\n---\n# Steps\nRun git rebase.\n",
      }),
    });
    if (!repo.ok) throw new Error("no repo");
    const input = inputOf(hookPayload("UserPromptSubmit", { prompt: "z:rebase#Steps" }));
    expect(answerHook(repo.value, { input, now }).used).toEqual([
      { note: "rebase", reason: "named" },
    ]);
  });

  test("a z:<name> whose note and offer are too long still gets its load command within the budget", () => {
    const root = "/repo";
    const description = "d".repeat(9300);
    const body = "b".repeat(4200);
    const repo = loadRepo(root, {
      files: memoryRepoFiles(root, {
        "big.md": `---\ndescription: ${description}\n---\n${body}\n`,
      }),
    });
    if (!repo.ok) throw new Error("no repo");
    const input = inputOf(hookPayload("UserPromptSubmit", { prompt: "please z:big" }));
    const context = answerHook(repo.value, { input, now }).result.context ?? "";
    expect({
      loads: context.includes("load="),
      fits: context.length < 9500,
    }).toEqual({ loads: true, fits: true });
  });
});
