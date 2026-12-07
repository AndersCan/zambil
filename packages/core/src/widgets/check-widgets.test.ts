import { describe, expect, test } from "vite-plus/test";
import { checkWidgets } from "./check-widgets.ts";

const options = { path: "notes/plan.md" };

describe("checkWidgets edges", () => {
  test("empty content has no problems", () => {
    expect(checkWidgets("", options)).toEqual([]);
  });

  test("a closed unknown widget with an empty body is still a warning", () => {
    expect(checkWidgets("```zambil-foo\n```\n", options)).toEqual([
      {
        severity: "warning",
        path: "notes/plan.md",
        message: "line 1: unknown widget zambil-foo, so it shows as a code block",
      },
    ]);
  });

  test("a tilde-fenced questions block is checked like a backtick one", () => {
    const content = "~~~zambil-questions\n- 1\n~~~\n";
    expect(checkWidgets(content, options)).toEqual([
      {
        severity: "error",
        path: "notes/plan.md",
        message: "line 1: zambil-questions: question 1: must be a mapping",
      },
    ]);
  });

  test("an unclosed questions block is not parsed, so its bad body gives only the fence error", () => {
    const content = "```zambil-questions\n- 1\n- 2\n";
    expect(checkWidgets(content, options)).toEqual([
      {
        severity: "error",
        path: "notes/plan.md",
        message: "line 1: zambil-questions has no closing fence",
      },
    ]);
  });

  test("invalid YAML in a questions block gives one error with the YAML problem", () => {
    const content = "```zambil-questions\n- id: [\n```\n";
    expect(checkWidgets(content, options)).toEqual([
      {
        severity: "error",
        path: "notes/plan.md",
        message: expect.stringMatching(/^line 1: zambil-questions: not valid YAML: /),
      },
    ]);
  });

  test("a recommend that is not an option is reported with its question number", () => {
    const content = [
      "```zambil-questions",
      "- id: a",
      "  ask: Pick",
      "  options: [x, y]",
      "  recommend: z",
      "```",
      "",
    ].join("\n");
    expect(checkWidgets(content, options)).toEqual([
      {
        severity: "error",
        path: "notes/plan.md",
        message: "line 1: zambil-questions: question 1: recommend must be one of the options",
      },
    ]);
  });

  test("the path option is put on every problem", () => {
    const content = "```zambil-foo\nx\n```\n```zambil-bar\n";
    const problems = checkWidgets(content, { path: "other/note.md" });
    expect(problems.map((problem) => problem.path)).toEqual(["other/note.md", "other/note.md"]);
  });
});
