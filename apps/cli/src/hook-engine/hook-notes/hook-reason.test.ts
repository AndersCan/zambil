import { describe, expect, test } from "vite-plus/test";
import { hookReason } from "./hook-reason.ts";

describe("hookReason", () => {
  test("names the prompt hook `prompt`, and the others by their words", () => {
    const names = ["UserPromptSubmit", "SessionStart", "SubagentStart", "Stop"];
    expect(names.map((name) => hookReason(name))).toEqual([
      "prompt",
      "session-start",
      "subagent-start",
      "stop",
    ]);
  });
});
