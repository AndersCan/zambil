import { describe, expect, test } from "vite-plus/test";
import { readList } from "./read-list.ts";
import type { VisibleLine } from "@zambil/core/scan-visible-lines";

function text(line: string): VisibleLine {
  return { kind: "text", text: line };
}

function depthsOf(lines: readonly VisibleLine[]): number[] {
  const read = readList(lines, { start: 0 });
  if (read?.block.kind !== "list") return [];
  return read.block.items.map((listItem) => listItem.depth);
}

describe("readList", () => {
  test("returns undefined when the start index is past the end", () => {
    expect(readList([text("- a")], { start: 1 })).toEqual(undefined);
  });

  test("reads an ordered list and keeps the item numbers out of the result", () => {
    expect(readList([text("1. a"), text("7. b")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: true,
        start: 1,
        items: [
          { text: "a", depth: 0, ordered: true, task: "none" },
          { text: "b", depth: 0, ordered: true, task: "none" },
        ],
      },
      next: 2,
    });
  });

  test("a marker with no text after it is an item with empty text", () => {
    expect(readList([text("-")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "", depth: 0, ordered: false, task: "none" }],
      },
      next: 1,
    });
  });

  test("a checkbox followed by a tab is not a task", () => {
    expect(readList([text("- [x]\tb")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "[x]\tb", depth: 0, ordered: false, task: "none" }],
      },
      next: 1,
    });
  });

  test("a checkbox whose mark is one code point is a done task", () => {
    expect(readList([text("- [😀] a")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a", depth: 0, ordered: false, task: "done" }],
      },
      next: 1,
    });
  });

  test("a checkbox whose mark is a closing bracket is a done task", () => {
    expect(readList([text("- []] a")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a", depth: 0, ordered: false, task: "done" }],
      },
      next: 1,
    });
  });

  test("a depth-2 item returns to a shallower depth through depth-1 items", () => {
    expect(
      readList([text("- a"), text("  - b"), text("    - c"), text("  - d")], { start: 0 }),
    ).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [
          { text: "a", depth: 0, ordered: false, task: "none" },
          { text: "b", depth: 1, ordered: false, task: "none" },
          { text: "c", depth: 2, ordered: false, task: "none" },
          { text: "d", depth: 1, ordered: false, task: "none" },
        ],
      },
      next: 4,
    });
  });

  test("a tab-indented item after a double-tab item returns to depth 1", () => {
    expect(depthsOf([text("- a"), text("\t- b"), text("\t\t- c"), text("\t- d")])).toEqual([
      0, 1, 2, 1,
    ]);
  });

  test("a three-space item and a two-space item under a flush item are both at depth 1", () => {
    expect(depthsOf([text("- a"), text("   - b"), text("  - c")])).toEqual([0, 1, 1]);
  });

  test("a three-space bullet under a numbered step is at depth 1", () => {
    expect(depthsOf([text("1. step"), text("   - detail")])).toEqual([0, 1]);
  });

  test("a continuation after a nested item joins that nested item", () => {
    expect(readList([text("- a"), text("  - b"), text("    c")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [
          { text: "a", depth: 0, ordered: false, task: "none" },
          { text: "b\nc", depth: 1, ordered: false, task: "none" },
        ],
      },
      next: 3,
    });
  });

  test("a continuation of a task item keeps its checkbox", () => {
    expect(readList([text("- [x] a"), text("  b"), text("  c")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a\nb\nc", depth: 0, ordered: false, task: "done" }],
      },
      next: 3,
    });
  });

  test("a whitespace-indented line after a space-only indent is a continuation of the item before", () => {
    expect(readList([text("- a"), text("\t\tb")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a\nb", depth: 0, ordered: false, task: "none" }],
      },
      next: 2,
    });
  });

  test("a thematic break at indent 0 ends the list", () => {
    expect(readList([text("- a"), text("* * *")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a", depth: 0, ordered: false, task: "none" }],
      },
      next: 1,
    });
  });

  test("an indented thematic break is a continuation line, not a marker", () => {
    expect(readList([text("- a"), text("  * * *")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a\n* * *", depth: 0, ordered: false, task: "none" }],
      },
      next: 2,
    });
  });

  test("a whitespace-only line at the end of the lines ends the list with next at that line", () => {
    expect(readList([text("- a"), text("  ")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a", depth: 0, ordered: false, task: "none" }],
      },
      next: 1,
    });
  });

  test("a list that runs to the end of the lines has next at the length", () => {
    expect(readList([text("- a"), text("- b")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [
          { text: "a", depth: 0, ordered: false, task: "none" },
          { text: "b", depth: 0, ordered: false, task: "none" },
        ],
      },
      next: 2,
    });
  });

  test("a single item with no later lines has next one past the start", () => {
    expect(readList([text("2. only")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: true,
        start: 2,
        items: [{ text: "only", depth: 0, ordered: true, task: "none" }],
      },
      next: 1,
    });
  });

  test("an item after a code line is not read", () => {
    const lines: VisibleLine[] = [
      text("- a"),
      { kind: "code", text: "x", fence: "inside" },
      text("- b"),
    ];
    expect(readList(lines, { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a", depth: 0, ordered: false, task: "none" }],
      },
      next: 1,
    });
  });

  test("reading from a later start leaves the earlier lines out", () => {
    const lines: VisibleLine[] = [
      text("- a"),
      { kind: "code", text: "x", fence: "inside" },
      text("3) b"),
    ];
    expect(readList(lines, { start: 2 })).toEqual({
      block: {
        kind: "list",
        ordered: true,
        start: 3,
        items: [{ text: "b", depth: 0, ordered: true, task: "none" }],
      },
      next: 3,
    });
  });
});
