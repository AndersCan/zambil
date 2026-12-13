import { answerHook } from "./answer-hook.ts";
import { describe, expect, test } from "vite-plus/test";
import { hookPayload } from "./hook-payloads.ts";
import { harness } from "../harness.ts";
import { loadRepo } from "@zambil/core/load-repo";
import { writeTestRepo } from "@zambil/core/write-test-repo";
import type { HookInput } from "@zambil/core/harness";

const now = new Date(2026, 10, 27, 9, 0);

function inputOf(payload: string): HookInput {
  const request = harness.readInput(payload);
  const input = request.ok && request.value !== undefined ? request.value.input : undefined;
  if (input === undefined) throw new Error("no input");
  return input;
}

describe("a named note that does not fit the budget", () => {
  test("is logged as used when its offer reaches the agent", async () => {
    const long = "word ".repeat(2000);
    const root = await writeTestRepo({
      "a.md": "---\ndescription: Alpha desc.\n---\nAlpha body.\n",
      "b.md": `---\ndescription: Bravo desc.\n---\n${long}\n`,
    });
    const repo = loadRepo(root);
    if (!repo.ok) throw new Error("no repo");
    const input = inputOf(hookPayload("UserPromptSubmit", { prompt: "z:a z:b" }));
    const { result, used } = answerHook(repo.value, { input, now });
    const context = harness.writeOutput({ result, input });
    expect({
      offerInContext:
        JSON.parse(context).hookSpecificOutput.additionalContext.includes('name="b" kind="note"'),
      used,
    }).toEqual({
      offerInContext: true,
      used: [
        { note: "a", reason: "named" },
        { note: "b", reason: "named" },
      ],
    });
  });
});
