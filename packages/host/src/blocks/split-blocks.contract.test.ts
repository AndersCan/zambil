import { describe, expect, test } from "vite-plus/test";
import { splitBlocks } from "./split-blocks.ts";
import type { VisibleLine } from "@zambil/core/scan-visible-lines";

function textLine(text: string): VisibleLine {
  return { kind: "text", text };
}

function openFence(text: string): VisibleLine {
  return { kind: "code", text, fence: "open" };
}

function insideFence(text: string): VisibleLine {
  return { kind: "code", text, fence: "inside" };
}

function closeFence(text: string): VisibleLine {
  return { kind: "code", text, fence: "close" };
}

describe("splitBlocks contract", () => {
  test("no lines give no blocks", () => {
    expect(splitBlocks([])).toStrictEqual([]);
  });

  describe("rule 1: fenced code", () => {
    test("open to close: language is the first word, code is the lines between joined with newline, kept as written", () => {
      const lines = [
        openFence("```ts"),
        insideFence("const a = 1;"),
        insideFence("  b"),
        closeFence("```"),
      ];
      expect(splitBlocks(lines)).toStrictEqual([
        { kind: "code", language: "ts", code: "const a = 1;\n  b" },
      ]);
    });

    test("no word after the fence gives language empty, and an empty close gives empty code", () => {
      expect(splitBlocks([openFence("```"), closeFence("```")])).toStrictEqual([
        { kind: "code", language: "", code: "" },
      ]);
    });

    test("language is only the first word after the fence characters", () => {
      expect(splitBlocks([openFence("~~~ js  extra"), insideFence("x")])).toStrictEqual([
        { kind: "code", language: "js", code: "x" },
      ]);
    });

    test("without a close line the block runs to the end, and blank code lines are kept", () => {
      expect(splitBlocks([openFence("```js"), insideFence("a"), insideFence("")])).toStrictEqual([
        { kind: "code", language: "js", code: "a\n" },
      ]);
    });
  });

  describe("rule 2: blank text lines are skipped", () => {
    test("empty and spaces-only text lines give no blocks", () => {
      expect(splitBlocks([textLine(""), textLine("   ")])).toStrictEqual([]);
    });

    test("a line that held only a block id is blank after the id is removed", () => {
      expect(splitBlocks([textLine(" ^abc")])).toStrictEqual([]);
    });
  });

  describe("rule 3: math", () => {
    test("a line $$ after trimming opens math; tex is the lines between joined with newline", () => {
      const lines = [textLine("  $$  "), textLine("x"), textLine("y"), textLine("$$")];
      expect(splitBlocks(lines)).toStrictEqual([{ kind: "math", tex: "x\ny" }]);
    });

    test("without a closing $$ line, math runs to the end and keeps lines as written", () => {
      expect(splitBlocks([textLine("$$"), textLine("a"), textLine("  b  ")])).toStrictEqual([
        { kind: "math", tex: "a\n  b  " },
      ]);
    });

    test("a line $$x$$ alone is math with tex x", () => {
      expect(splitBlocks([textLine("$$x$$")])).toStrictEqual([{ kind: "math", tex: "x" }]);
    });

    test("math ends only at a line that is $$ after trimming, so $$x$$ lines stay inside", () => {
      const lines = [
        textLine("$$"),
        textLine("a"),
        textLine("$$x$$"),
        textLine("b"),
        textLine("$$"),
      ];
      expect(splitBlocks(lines)).toStrictEqual([{ kind: "math", tex: "a\n$$x$$\nb" }]);
    });
  });

  describe("rule 4: heading, rule, quote, list, table, in that order", () => {
    test("a heading line gives level and text, closing hashes removed", () => {
      expect(splitBlocks([textLine("## Steps ##")])).toStrictEqual([
        { kind: "heading", level: 2, text: "Steps" },
      ]);
    });

    test("#tag is not a heading and becomes a paragraph", () => {
      expect(splitBlocks([textLine("#tag")])).toStrictEqual([{ kind: "paragraph", text: "#tag" }]);
    });

    test("a thematic break gives a rule block", () => {
      expect(splitBlocks([textLine("---")])).toStrictEqual([{ kind: "rule" }]);
    });

    test("two dashes are not a rule and form a paragraph", () => {
      expect(splitBlocks([textLine("--")])).toStrictEqual([{ kind: "paragraph", text: "--" }]);
    });

    test("a rule line wins over a list marker", () => {
      expect(splitBlocks([textLine("* * *")])).toStrictEqual([{ kind: "rule" }]);
    });

    test("consecutive quote lines form one quote with stripped lines joined by newline", () => {
      expect(splitBlocks([textLine("> a"), textLine("> b")])).toStrictEqual([
        { kind: "quote", body: "a\nb" },
      ]);
    });

    test("a first quote line [!type] title gives a callout, body is the other lines", () => {
      expect(splitBlocks([textLine("> [!note] Hi"), textLine("> body")])).toStrictEqual([
        { kind: "callout", type: "note", title: "Hi", fold: "none", body: "body" },
      ]);
    });

    test("callout with - fold and no title takes the capitalised type as title", () => {
      expect(splitBlocks([textLine("> [!Tip]-")])).toStrictEqual([
        { kind: "callout", type: "tip", title: "Tip", fold: "closed", body: "" },
      ]);
    });

    test("nested unordered items give a list with depths, start 1", () => {
      expect(splitBlocks([textLine("- a"), textLine("  - b"), textLine("- c")])).toStrictEqual([
        {
          kind: "list",
          ordered: false,
          start: 1,
          items: [
            { text: "a", depth: 0, ordered: false, task: "none" },
            { text: "b", depth: 1, ordered: false, task: "none" },
            { text: "c", depth: 0, ordered: false, task: "none" },
          ],
        },
      ]);
    });

    test("an ordered list takes start from its first number, and checkboxes set task", () => {
      expect(splitBlocks([textLine("3) [ ] x"), textLine("4. [x] y")])).toStrictEqual([
        {
          kind: "list",
          ordered: true,
          start: 3,
          items: [
            { text: "x", depth: 0, ordered: true, task: "open" },
            { text: "y", depth: 0, ordered: true, task: "done" },
          ],
        },
      ]);
    });

    test("a header, delimiter line with aligned cells gives a table", () => {
      expect(
        splitBlocks([textLine("| a | b |"), textLine("| :- | -: |"), textLine("| 1 | 2 |")]),
      ).toStrictEqual([
        { kind: "table", header: ["a", "b"], align: ["left", "right"], rows: [["1", "2"]] },
      ]);
    });
  });

  describe("rule 5: paragraphs", () => {
    test("consecutive text lines are trimmed and joined with newline", () => {
      expect(splitBlocks([textLine("  one  "), textLine("two  ")])).toStrictEqual([
        { kind: "paragraph", text: "one\ntwo" },
      ]);
    });

    test("a blank line ends a paragraph", () => {
      expect(splitBlocks([textLine("a"), textLine(""), textLine("b")])).toStrictEqual([
        { kind: "paragraph", text: "a" },
        { kind: "paragraph", text: "b" },
      ]);
    });

    test("a heading line ends a paragraph", () => {
      expect(splitBlocks([textLine("a"), textLine("# H")])).toStrictEqual([
        { kind: "paragraph", text: "a" },
        { kind: "heading", level: 1, text: "H" },
      ]);
    });

    test("a list line ends a paragraph", () => {
      expect(splitBlocks([textLine("a"), textLine("- b")])).toStrictEqual([
        { kind: "paragraph", text: "a" },
        {
          kind: "list",
          ordered: false,
          start: 1,
          items: [{ text: "b", depth: 0, ordered: false, task: "none" }],
        },
      ]);
    });

    test("a table header line does not end a paragraph", () => {
      expect(splitBlocks([textLine("a"), textLine("| x |"), textLine("| - |")])).toStrictEqual([
        { kind: "paragraph", text: "a\n| x |\n| - |" },
      ]);
    });

    test("a $$ line ends a paragraph", () => {
      expect(
        splitBlocks([textLine("a"), textLine("$$"), textLine("b"), textLine("$$")]),
      ).toStrictEqual([
        { kind: "paragraph", text: "a" },
        { kind: "math", tex: "b" },
      ]);
    });

    test("a fenced code opener ends a paragraph", () => {
      expect(splitBlocks([textLine("a"), openFence("```"), closeFence("```")])).toStrictEqual([
        { kind: "paragraph", text: "a" },
        { kind: "code", language: "", code: "" },
      ]);
    });

    test("a quote line ends a paragraph", () => {
      expect(splitBlocks([textLine("a"), textLine("> b")])).toStrictEqual([
        { kind: "paragraph", text: "a" },
        { kind: "quote", body: "b" },
      ]);
    });

    test("a thematic break ends a paragraph", () => {
      expect(splitBlocks([textLine("a"), textLine("---")])).toStrictEqual([
        { kind: "paragraph", text: "a" },
        { kind: "rule" },
      ]);
    });
  });

  describe("trailing block id removal on text lines", () => {
    test("a trailing ' ^id' of letters, digits and hyphens is removed", () => {
      expect(splitBlocks([textLine("a ^ab-12")])).toStrictEqual([{ kind: "paragraph", text: "a" }]);
    });

    test("an id not at the line end is kept", () => {
      expect(splitBlocks([textLine("a ^b c")])).toStrictEqual([
        { kind: "paragraph", text: "a ^b c" },
      ]);
    });

    test("a character outside letters, digits and hyphen stops the id from matching", () => {
      expect(splitBlocks([textLine("a ^b_1")])).toStrictEqual([
        { kind: "paragraph", text: "a ^b_1" },
      ]);
    });

    test("the id is removed before the heading rule reads the line", () => {
      expect(splitBlocks([textLine("# T ^x1")])).toStrictEqual([
        { kind: "heading", level: 1, text: "T" },
      ]);
    });

    test("code lines are not stripped of an id", () => {
      expect(
        splitBlocks([openFence("```"), insideFence("x ^abc"), closeFence("```")]),
      ).toStrictEqual([{ kind: "code", language: "", code: "x ^abc" }]);
    });
  });
});
