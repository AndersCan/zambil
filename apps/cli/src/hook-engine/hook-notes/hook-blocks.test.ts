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

describe("hookBlocks usage", () => {
  test("a hook note whose name another note shares shows only a warning, so it is not a use", () => {
    const root = "/repo";
    const repo = loadRepo(root, {
      files: memoryRepoFiles(root, {
        "a/guide.md": "---\ndescription: Guide.\nhooks: session-start\n---\nGUIDE-BODY\n",
        "b/guide.md": "Other guide.\n",
      }),
    });
    if (!repo.ok) throw new Error("no repo");
    const input = inputOf(hookPayload("SessionStart", { source: "startup" }));
    const answered = answerHook(repo.value, { input, now });
    const context = answered.result.context ?? "";
    expect({ shows: context.includes("GUIDE-BODY"), used: answered.used }).toEqual({
      shows: false,
      used: [],
    });
  });
});
