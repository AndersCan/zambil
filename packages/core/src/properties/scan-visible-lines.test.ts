import { describe, expect, test } from "vite-plus/test";
import { scanVisibleLines } from "./scan-visible-lines.ts";

describe("scanVisibleLines", () => {
  test("an indented code line right after a heading does not open a comment", () => {
    expect(scanVisibleLines("# Title\n    %% secret\n\nVisible after")).toEqual([
      { kind: "text", text: "# Title" },
      { kind: "text", text: "    %% secret" },
      { kind: "text", text: "" },
      { kind: "text", text: "Visible after" },
    ]);
  });

  test("a fence of the same kind and length closes the block", () => {
    expect(scanVisibleLines("```\n%% in code\n```\nVisible")).toEqual([
      { kind: "code", text: "```", fence: "open" },
      { kind: "code", text: "%% in code", fence: "inside" },
      { kind: "code", text: "```", fence: "close" },
      { kind: "text", text: "Visible" },
    ]);
  });

  test("a fence of the other kind does not close the block", () => {
    expect(scanVisibleLines("```\n~~~\n%% x\n```\nVisible")).toEqual([
      { kind: "code", text: "```", fence: "open" },
      { kind: "code", text: "~~~", fence: "inside" },
      { kind: "code", text: "%% x", fence: "inside" },
      { kind: "code", text: "```", fence: "close" },
      { kind: "text", text: "Visible" },
    ]);
  });

  test("a shorter fence does not close the block", () => {
    expect(scanVisibleLines("````\n```\n%% x\n````\nVisible")).toEqual([
      { kind: "code", text: "````", fence: "open" },
      { kind: "code", text: "```", fence: "inside" },
      { kind: "code", text: "%% x", fence: "inside" },
      { kind: "code", text: "````", fence: "close" },
      { kind: "text", text: "Visible" },
    ]);
  });

  test("an indented code line after a setext heading underline does not open a comment", () => {
    expect(scanVisibleLines("Title\n=====\n    %% secret\n\nVisible after")).toEqual([
      { kind: "text", text: "Title" },
      { kind: "text", text: "=====" },
      { kind: "text", text: "    %% secret" },
      { kind: "text", text: "" },
      { kind: "text", text: "Visible after" },
    ]);
  });

  test("an indented code line after a thematic break does not open a comment", () => {
    expect(scanVisibleLines("Text\n\n---\n    %% secret\n\nVisible after")).toEqual([
      { kind: "text", text: "Text" },
      { kind: "text", text: "" },
      { kind: "text", text: "---" },
      { kind: "text", text: "    %% secret" },
      { kind: "text", text: "" },
      { kind: "text", text: "Visible after" },
    ]);
  });

  test("an indented code line after a closing fence does not open a comment", () => {
    expect(scanVisibleLines("Intro line\n```\ncode\n```\n    %% hidden?\nsecret line\n")).toEqual([
      { kind: "text", text: "Intro line" },
      { kind: "code", text: "```", fence: "open" },
      { kind: "code", text: "code", fence: "inside" },
      { kind: "code", text: "```", fence: "close" },
      { kind: "text", text: "    %% hidden?" },
      { kind: "text", text: "secret line" },
      { kind: "text", text: "" },
    ]);
  });

  test("an indented line after a closing fence in a list item is text, so its comment still hides the rest", () => {
    expect(scanVisibleLines("- item\n  ```\n  code\n  ```\n    %% x\nsecret line")).toEqual([
      { kind: "text", text: "- item" },
      { kind: "code", text: "  ```", fence: "open" },
      { kind: "code", text: "  code", fence: "inside" },
      { kind: "code", text: "  ```", fence: "close" },
      { kind: "text", text: "    " },
      { kind: "text", text: "" },
    ]);
  });

  test("an indented line four spaces past the content column of a list item is code", () => {
    expect(scanVisibleLines("- item\n  ```\n  code\n  ```\n\n      %% x\nsecret")).toEqual([
      { kind: "text", text: "- item" },
      { kind: "code", text: "  ```", fence: "open" },
      { kind: "code", text: "  code", fence: "inside" },
      { kind: "code", text: "  ```", fence: "close" },
      { kind: "text", text: "" },
      { kind: "text", text: "      %% x" },
      { kind: "text", text: "secret" },
    ]);
  });

  test("a list item with a gap of three spaces has its content at the fourth column", () => {
    expect(scanVisibleLines("-   item\n\n      %% x\nsecret")).toEqual([
      { kind: "text", text: "-   item" },
      { kind: "text", text: "" },
      { kind: "text", text: "      " },
      { kind: "text", text: "" },
    ]);
  });

  test("a list item with a gap of four spaces has its content at the fifth column", () => {
    expect(scanVisibleLines("-    item\n\n      %% x\nsecret")).toEqual([
      { kind: "text", text: "-    item" },
      { kind: "text", text: "" },
      { kind: "text", text: "      " },
      { kind: "text", text: "" },
    ]);
  });

  test("a list item with a gap of five spaces has its content one column after the marker", () => {
    expect(scanVisibleLines("-     item\n\n      %% x\nsecret")).toEqual([
      { kind: "text", text: "-     item" },
      { kind: "text", text: "" },
      { kind: "text", text: "      %% x" },
      { kind: "text", text: "secret" },
    ]);
  });

  test("a heading inside a list item keeps the list, so an indented line after it is still text", () => {
    expect(scanVisibleLines("- item\n  ```\n  code\n  ```\n  # h\n    %% x\nsecret")).toEqual([
      { kind: "text", text: "- item" },
      { kind: "code", text: "  ```", fence: "open" },
      { kind: "code", text: "  code", fence: "inside" },
      { kind: "code", text: "  ```", fence: "close" },
      { kind: "text", text: "  # h" },
      { kind: "text", text: "    " },
      { kind: "text", text: "" },
    ]);
  });

  test("a thematic break is not a list item", () => {
    expect(scanVisibleLines("- item\n  ```\n  code\n  ```\n* * *\n    %% x\nsecret")).toEqual([
      { kind: "text", text: "- item" },
      { kind: "code", text: "  ```", fence: "open" },
      { kind: "code", text: "  code", fence: "inside" },
      { kind: "code", text: "  ```", fence: "close" },
      { kind: "text", text: "* * *" },
      { kind: "text", text: "    %% x" },
      { kind: "text", text: "secret" },
    ]);
  });

  test("an indented code block goes on over its next indented line", () => {
    expect(scanVisibleLines("    code\n    %% still code\n\nVisible")).toEqual([
      { kind: "text", text: "    code" },
      { kind: "text", text: "    %% still code" },
      { kind: "text", text: "" },
      { kind: "text", text: "Visible" },
    ]);
  });
});
