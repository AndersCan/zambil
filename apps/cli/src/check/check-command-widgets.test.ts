import { describe, expect, test } from "vite-plus/test";
import { checkCommand } from "./check-command.ts";
import { writeTestRepo } from "@zambil/core/write-test-repo";

describe("checkCommand widget problems", () => {
  test("prints a zambil-questions problem with its path and exits with 1", async () => {
    const root = await writeTestRepo({
      "plan.md":
        "---\ndescription: Plan.\n---\n# Plan\n\n```zambil-questions\n- id: storage\n  ask: Where?\n",
    });
    const printed: string[] = [];
    const output = {
      write: (text: string) => printed.push(text),
      error: (text: string) => printed.push(text),
    };
    const code = await checkCommand.run({
      args: ["--repo", root],
      config: { environment: { home: "/home/ada", workingFolder: "/" } },
      input: { readAll: () => Promise.resolve("") },
      output,
      now: new Date(),
    });
    expect({ code, printed: printed.join("") }).toEqual({
      code: 1,
      printed: expect.stringContaining(
        "plan.md: error: line 6: zambil-questions has no closing fence",
      ),
    });
  });
});
