import { describe, expect, test } from "vite-plus/test";
import { splitBlocks } from "./split-blocks.ts";
import type { VisibleLine } from "@zambil/core/scan-visible-lines";

function textLine(text: string): VisibleLine {
  return { kind: "text", text };
}

function openFence(text: string): VisibleLine {
  return { kind: "code", text, fence: "open" };
}

function closeFence(text: string): VisibleLine {
  return { kind: "code", text, fence: "close" };
}

describe("splitBlocks", () => {
  test("a stray code line outside a fence is skipped", () => {
    expect(
      splitBlocks([{ kind: "code", text: "x", fence: "inside" }, textLine("a")]),
    ).toStrictEqual([{ kind: "paragraph", text: "a" }]);
  });

  test("a paragraph ends at a fenced code opener, which starts a code block after it", () => {
    expect(splitBlocks([textLine("a"), openFence("```py"), closeFence("```")])).toStrictEqual([
      { kind: "paragraph", text: "a" },
      { kind: "code", language: "py", code: "" },
    ]);
  });

  test("a fence line with only spaces before the fence characters keeps the language", () => {
    expect(splitBlocks([openFence("   ```  rust "), closeFence("```")])).toStrictEqual([
      { kind: "code", language: "rust", code: "" },
    ]);
  });

  test("inline math trims the tex inside the delimiters", () => {
    expect(splitBlocks([textLine("$$  x + 1  $$")])).toStrictEqual([
      { kind: "math", tex: "x + 1" },
    ]);
  });

  test("a $$x$$ line ends a paragraph", () => {
    expect(splitBlocks([textLine("a"), textLine("$$x$$")])).toStrictEqual([
      { kind: "paragraph", text: "a" },
      { kind: "math", tex: "x" },
    ]);
  });

  test("a block id is removed from a table row and from a list item", () => {
    expect(
      splitBlocks([
        textLine("| a | b"),
        textLine("| - | -"),
        textLine("| 1 | 2 ^r1"),
        textLine("- item ^i2"),
      ]),
    ).toStrictEqual([
      { kind: "table", header: ["a", "b"], align: ["none", "none"], rows: [["1", "2"]] },
      {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "item", depth: 0, ordered: false, task: "none" }],
      },
    ]);
  });

  test("a blank text line between two lists splits them into two blocks", () => {
    expect(splitBlocks([textLine("- a"), textLine(""), textLine("- b")])).toStrictEqual([
      {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a", depth: 0, ordered: false, task: "none" }],
      },
      {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "b", depth: 0, ordered: false, task: "none" }],
      },
    ]);
  });

  test("a line with $$ at only one end is a paragraph, not inline math", () => {
    expect(splitBlocks([textLine("$$xy"), textLine("xy$$")])).toStrictEqual([
      { kind: "paragraph", text: "$$xy\nxy$$" },
    ]);
  });

  test("a line with more than one $$ span is a paragraph, not inline math", () => {
    expect(splitBlocks([textLine("$$a$$ and $$b$$")])).toStrictEqual([
      { kind: "paragraph", text: "$$a$$ and $$b$$" },
    ]);
  });

  test("a line with more than one $$ span does not end a paragraph", () => {
    expect(splitBlocks([textLine("a"), textLine("$$a$$ and $$b$$")])).toStrictEqual([
      { kind: "paragraph", text: "a\n$$a$$ and $$b$$" },
    ]);
  });

  test("a line of exactly four dollar signs is inline math with empty tex", () => {
    expect(splitBlocks([textLine("$$$$")])).toStrictEqual([{ kind: "math", tex: "" }]);
  });

  test("an unclosed code block with no lines after the opener gives empty code", () => {
    expect(splitBlocks([openFence("~~~")])).toStrictEqual([
      { kind: "code", language: "", code: "" },
    ]);
  });
});
