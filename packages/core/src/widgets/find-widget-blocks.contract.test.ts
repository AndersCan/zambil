import { describe, expect, test } from "vite-plus/test";
import { findWidgetBlocks } from "./find-widget-blocks.ts";

describe("findWidgetBlocks", () => {
  test("includes a zambil- info string with exactly one character after the prefix", () => {
    expect(findWidgetBlocks("```zambil-x\nbody\n```")).toEqual([
      { widget: "x", body: "body", line: 1, closed: true },
    ]);
  });

  test("excludes an info string that is `zambil-` with nothing after it", () => {
    expect(findWidgetBlocks("```zambil-\nbody\n```")).toEqual([]);
  });

  test("excludes info strings whose first word lacks the zambil- prefix", () => {
    const content = [
      "```zambil",
      "a",
      "```",
      "```zambilx-q",
      "b",
      "```",
      "```js zambil-q",
      "c",
      "```",
    ].join("\n");
    expect(findWidgetBlocks(content)).toEqual([]);
  });

  test("takes the widget from the first word when the info string has more words", () => {
    expect(findWidgetBlocks("```zambil-questions extra words\nbody\n```")).toEqual([
      { widget: "questions", body: "body", line: 1, closed: true },
    ]);
  });

  test("keeps the widget name as written, case and dashes included", () => {
    expect(findWidgetBlocks("```zambil-Quiz-v2\nbody\n```")).toEqual([
      { widget: "Quiz-v2", body: "body", line: 1, closed: true },
    ]);
  });

  test("returns blocks top to bottom, skipping non-zambil blocks between them", () => {
    const content = [
      "```zambil-first",
      "one",
      "```",
      "```ts",
      "const a = 1;",
      "```",
      "```zambil-second",
      "two",
      "```",
    ].join("\n");
    expect(findWidgetBlocks(content)).toEqual([
      { widget: "first", body: "one", line: 1, closed: true },
      { widget: "second", body: "two", line: 7, closed: true },
    ]);
  });

  test("counts line numbers from the start of the file, frontmatter included", () => {
    const content = [
      "---",
      "title: Notes",
      "tags: []",
      "---",
      "# Heading",
      "```zambil-a",
      "x",
      "```",
    ].join("\n");
    expect(findWidgetBlocks(content)).toEqual([{ widget: "a", body: "x", line: 6, closed: true }]);
  });

  test("scans frontmatter too, so a block inside it is returned", () => {
    const content = ["---", "```zambil-a", "k: v", "```", "---"].join("\n");
    expect(findWidgetBlocks(content)).toEqual([
      { widget: "a", body: "k: v", line: 2, closed: true },
    ]);
  });

  test("joins the lines between the fences with newlines, keeping blank and indented lines as written", () => {
    const content = ["```zambil-a", "first", "", "  indented", "%% not a comment here", "```"].join(
      "\n",
    );
    expect(findWidgetBlocks(content)).toEqual([
      {
        widget: "a",
        body: "first\n\n  indented\n%% not a comment here",
        line: 1,
        closed: true,
      },
    ]);
  });

  test("gives an empty body when a closed block has no lines between its fences", () => {
    expect(findWidgetBlocks("```zambil-a\n```")).toEqual([
      { widget: "a", body: "", line: 1, closed: true },
    ]);
  });

  test("runs an unclosed block to the end of the file and marks it not closed", () => {
    expect(findWidgetBlocks("```zambil-a\nx\ny")).toEqual([
      { widget: "a", body: "x\ny", line: 1, closed: false },
    ]);
  });

  test("opens no block for a fence inside a %% comment", () => {
    const content = ["%%", "```zambil-a", "x", "```", "%%"].join("\n");
    expect(findWidgetBlocks(content)).toEqual([]);
  });

  test("finds a block again once the %% comment has closed", () => {
    const content = ["%%", "```zambil-a", "%%", "```zambil-b", "```"].join("\n");
    expect(findWidgetBlocks(content)).toEqual([{ widget: "b", body: "", line: 4, closed: true }]);
  });

  test("skips another fenced block whole, so a zambil- fence inside it is not a block", () => {
    const content = ["````md", "```zambil-a", "x", "```", "````"].join("\n");
    expect(findWidgetBlocks(content)).toEqual([]);
  });

  test("splits lines on \\r\\n and keeps no \\r in the body", () => {
    expect(findWidgetBlocks("```zambil-a\r\nfirst\r\nsecond\r\n```\r\n")).toEqual([
      { widget: "a", body: "first\nsecond", line: 1, closed: true },
    ]);
  });

  test("hides every later block behind an unclosed non-widget fence", () => {
    const content = ["```ts", "const a = 1;", "```zambil-b", "two", "```"].join("\n");
    expect(findWidgetBlocks(content)).toEqual([]);
  });

  test("matches zambil- case-sensitively", () => {
    const content = ["```ZAMBIL-a", "x", "```", "```Zambil-b", "y", "```"].join("\n");
    expect(findWidgetBlocks(content)).toEqual([]);
  });

  test("splits the info string into words on spaces and tabs", () => {
    const content = ["```zambil-a b", "x", "```", "```zambil-c\td", "y", "```"].join("\n");
    expect(findWidgetBlocks(content)).toEqual([
      { widget: "a", body: "x", line: 1, closed: true },
      { widget: "c", body: "y", line: 4, closed: true },
    ]);
  });

  test("adds no empty body line for a final newline in an unclosed block", () => {
    expect(findWidgetBlocks("```zambil-a\nx\n")).toEqual([
      { widget: "a", body: "x", line: 1, closed: false },
    ]);
  });
});
