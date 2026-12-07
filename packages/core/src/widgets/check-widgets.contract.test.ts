import { describe, expect, test } from "vite-plus/test";
import { checkWidgets } from "./check-widgets.ts";

const options = { path: "notes/plan.md" };

describe("checkWidgets", () => {
  test("a note with no widget blocks has no problems", () => {
    const content = "# Plan\n\n```ts\nconst a = 1;\n```\n\n```zambil-\nbody\n```\n";
    expect(checkWidgets(content, options)).toEqual([]);
  });

  test("an unclosed questions block gives one error at its opening line and nothing else", () => {
    const content = "```zambil-questions\n- 1\n";
    expect(checkWidgets(content, options)).toEqual([
      {
        severity: "error",
        path: "notes/plan.md",
        message: "line 1: zambil-questions has no closing fence",
      },
    ]);
  });

  test("an unclosed block of an unknown widget is an error, not a warning", () => {
    const content = "```zambil-foo\nhello";
    expect(checkWidgets(content, options)).toEqual([
      {
        severity: "error",
        path: "notes/plan.md",
        message: "line 1: zambil-foo has no closing fence",
      },
    ]);
  });

  test("a closed block of an unknown widget is a warning", () => {
    const content = "```zambil-foo\nhello\n```\n";
    expect(checkWidgets(content, options)).toEqual([
      {
        severity: "warning",
        path: "notes/plan.md",
        message: "line 1: unknown widget zambil-foo, so it shows as a code block",
      },
    ]);
  });

  test("the line number counts from the top of the file, frontmatter included", () => {
    const content = "---\ntitle: x\n---\n\nText\n```zambil-foo\nbody\n```\n";
    expect(checkWidgets(content, options)).toEqual([
      {
        severity: "warning",
        path: "notes/plan.md",
        message: "line 6: unknown widget zambil-foo, so it shows as a code block",
      },
    ]);
  });

  test("the widget name is taken as written, so a capitalised name is unknown", () => {
    const content = "```zambil-Questions\n- 1\n```\n";
    expect(checkWidgets(content, options)).toEqual([
      {
        severity: "warning",
        path: "notes/plan.md",
        message: "line 1: unknown widget zambil-Questions, so it shows as a code block",
      },
    ]);
  });

  test("the widget is the first word of the info string", () => {
    const content = "```zambil-questions extra\n- 1\n```\n";
    expect(checkWidgets(content, options)).toEqual([
      {
        severity: "error",
        path: "notes/plan.md",
        message: "line 1: zambil-questions: question 1: must be a mapping",
      },
    ]);
  });

  test("an empty questions block is a single error about the list", () => {
    const content = "```zambil-questions\n```\n";
    expect(checkWidgets(content, options)).toEqual([
      {
        severity: "error",
        path: "notes/plan.md",
        message: "line 1: zambil-questions: the body must be a list of questions",
      },
    ]);
  });

  test("each parseQuestions problem gives its own error, in order", () => {
    const content = [
      "```zambil-questions",
      "- 1",
      "- id: a",
      "  ask: Pick",
      "  options: [x]",
      "- id: a",
      "  ask: Pick",
      "  options: [x, y]",
      "```",
      "",
    ].join("\n");
    expect(checkWidgets(content, options)).toEqual([
      {
        severity: "error",
        path: "notes/plan.md",
        message: "line 1: zambil-questions: question 1: must be a mapping",
      },
      {
        severity: "error",
        path: "notes/plan.md",
        message:
          "line 1: zambil-questions: question 2: options must list at least two choices, each text or a number",
      },
      {
        severity: "error",
        path: "notes/plan.md",
        message: 'line 1: zambil-questions: question 3: id "a" is used twice',
      },
    ]);
  });

  test("valid questions give no problems", () => {
    const content = [
      "```zambil-questions",
      "- id: pick-db",
      "  ask: Which database?",
      "  options: [postgres, sqlite]",
      "  recommend: postgres",
      "  answer: sqlite",
      "```",
      "",
    ].join("\n");
    expect(checkWidgets(content, options)).toEqual([]);
  });

  test("problems of separate blocks are listed block by block, top to bottom", () => {
    const content = [
      "```zambil-zeta",
      "```",
      "```zambil-questions",
      "- 1",
      "```",
      "```zambil-alpha",
      "x",
      "",
    ].join("\n");
    expect(checkWidgets(content, options)).toEqual([
      {
        severity: "warning",
        path: "notes/plan.md",
        message: "line 1: unknown widget zambil-zeta, so it shows as a code block",
      },
      {
        severity: "error",
        path: "notes/plan.md",
        message: "line 3: zambil-questions: question 1: must be a mapping",
      },
      {
        severity: "error",
        path: "notes/plan.md",
        message: "line 6: zambil-alpha has no closing fence",
      },
    ]);
  });

  test("a widget fence inside a %% comment opens no block", () => {
    const content = "%%\n```zambil-foo\n%%\n";
    expect(checkWidgets(content, options)).toEqual([]);
  });

  test("a widget fence inside another code block is not a block", () => {
    const content = "```ts\n```zambil-foo\n```\n";
    expect(checkWidgets(content, options)).toEqual([]);
  });
});
