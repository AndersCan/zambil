import { describe, expect, test } from "vite-plus/test";
import { readList } from "./read-list.ts";
import type { VisibleLine } from "@zambil/core/scan-visible-lines";

function text(line: string): VisibleLine {
  return { kind: "text", text: line };
}

describe("readList contract", () => {
  describe("returns undefined unless the start line is a text line with a list marker", () => {
    test("a text line without a marker", () => {
      expect(readList([text("plain")], { start: 0 })).toEqual(undefined);
    });

    test("a code line, even when its text looks like a marker", () => {
      const lines: VisibleLine[] = [{ kind: "code", text: "- a", fence: "inside" }];
      expect(readList(lines, { start: 0 })).toEqual(undefined);
    });

    test("a thematic break, which is not a marker", () => {
      expect(readList([text("* * *")], { start: 0 })).toEqual(undefined);
    });

    test("a blank line", () => {
      expect(readList([text("")], { start: 0 })).toEqual(undefined);
    });
  });

  test("reads from options.start, not from the first line", () => {
    const lines = [text("plain"), text("- a"), text("- b"), text("plain")];
    expect(readList(lines, { start: 1 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [
          { text: "a", depth: 0, ordered: false, task: "none" },
          { text: "b", depth: 0, ordered: false, task: "none" },
        ],
      },
      next: 3,
    });
  });

  test("an unordered first marker gives ordered false and start 1", () => {
    expect(readList([text("- a")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a", depth: 0, ordered: false, task: "none" }],
      },
      next: 1,
    });
  });

  test("an ordered first marker gives ordered true and its number as start", () => {
    expect(readList([text("3. a"), text("4. b")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: true,
        start: 3,
        items: [
          { text: "a", depth: 0, ordered: true, task: "none" },
          { text: "b", depth: 0, ordered: true, task: "none" },
        ],
      },
      next: 2,
    });
  });

  test("a ) delimiter is ordered, and 0 is a valid start", () => {
    expect(readList([text("0) a")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: true,
        start: 0,
        items: [{ text: "a", depth: 0, ordered: true, task: "none" }],
      },
      next: 1,
    });
  });

  test("later item numbers do not change start or ordered", () => {
    expect(readList([text("2. a"), text("9. b")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: true,
        start: 2,
        items: [
          { text: "a", depth: 0, ordered: true, task: "none" },
          { text: "b", depth: 0, ordered: true, task: "none" },
        ],
      },
      next: 2,
    });
  });

  test("markers of the same kind with different characters are all items", () => {
    expect(readList([text("- a"), text("* b"), text("+ c")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [
          { text: "a", depth: 0, ordered: false, task: "none" },
          { text: "b", depth: 0, ordered: false, task: "none" },
          { text: "c", depth: 0, ordered: false, task: "none" },
        ],
      },
      next: 3,
    });
  });

  test("an other-kind marker at indent 0 ends the list", () => {
    expect(readList([text("1. a"), text("- b")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: true,
        start: 1,
        items: [{ text: "a", depth: 0, ordered: true, task: "none" }],
      },
      next: 1,
    });
  });

  test("an other-kind marker at indent 1 is a sibling at depth 0", () => {
    expect(readList([text("1. a"), text(" - b")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: true,
        start: 1,
        items: [
          { text: "a", depth: 0, ordered: true, task: "none" },
          { text: "b", depth: 0, ordered: false, task: "none" },
        ],
      },
      next: 2,
    });
  });

  test("an other-kind marker at indent 2 is an item at depth 1", () => {
    expect(readList([text("1. a"), text("  - b")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: true,
        start: 1,
        items: [
          { text: "a", depth: 0, ordered: true, task: "none" },
          { text: "b", depth: 1, ordered: false, task: "none" },
        ],
      },
      next: 2,
    });
  });

  test("the first item is at depth 0 whatever its indent", () => {
    expect(readList([text("\t- a")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a", depth: 0, ordered: false, task: "none" }],
      },
      next: 1,
    });
  });

  test("items indented less than 2 past the open item are its siblings", () => {
    expect(
      readList([text("- a"), text(" - b"), text("  - c"), text("   - d")], { start: 0 }),
    ).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [
          { text: "a", depth: 0, ordered: false, task: "none" },
          { text: "b", depth: 0, ordered: false, task: "none" },
          { text: "c", depth: 0, ordered: false, task: "none" },
          { text: "d", depth: 0, ordered: false, task: "none" },
        ],
      },
      next: 4,
    });
  });

  test("a later depth is capped at the depth of the item before plus one", () => {
    expect(readList([text("- a"), text("        - b")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [
          { text: "a", depth: 0, ordered: false, task: "none" },
          { text: "b", depth: 1, ordered: false, task: "none" },
        ],
      },
      next: 2,
    });
  });

  test("an item returns to the depth of the nearest shallower item", () => {
    expect(
      readList([text("- a"), text("    - b"), text("        - c"), text("    - d")], { start: 0 }),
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

  test("a tab counts as indent 4 for depth", () => {
    expect(readList([text("- a"), text("\t- b")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [
          { text: "a", depth: 0, ordered: false, task: "none" },
          { text: "b", depth: 1, ordered: false, task: "none" },
        ],
      },
      next: 2,
    });
  });

  test("an item at indent 0 returns to depth 0", () => {
    expect(readList([text("- a"), text("    - b"), text("- c")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [
          { text: "a", depth: 0, ordered: false, task: "none" },
          { text: "b", depth: 1, ordered: false, task: "none" },
          { text: "c", depth: 0, ordered: false, task: "none" },
        ],
      },
      next: 3,
    });
  });

  test("[ ] is an open task", () => {
    expect(readList([text("- [ ] a")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a", depth: 0, ordered: false, task: "open" }],
      },
      next: 1,
    });
  });

  test("[x] is a done task", () => {
    expect(readList([text("- [x] a")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a", depth: 0, ordered: false, task: "done" }],
      },
      next: 1,
    });
  });

  test("any single character other than a space is done", () => {
    expect(readList([text("- [X] a")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a", depth: 0, ordered: false, task: "done" }],
      },
      next: 1,
    });
  });

  test("a checkbox with no space after ] is not a task", () => {
    expect(readList([text("- [x]a")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "[x]a", depth: 0, ordered: false, task: "none" }],
      },
      next: 1,
    });
  });

  test("a checkbox with two characters is not a task", () => {
    expect(readList([text("- [xy] a")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "[xy] a", depth: 0, ordered: false, task: "none" }],
      },
      next: 1,
    });
  });

  test("brackets with no character are not a task", () => {
    expect(readList([text("- [] a")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "[] a", depth: 0, ordered: false, task: "none" }],
      },
      next: 1,
    });
  });

  test("[x] at the end of the line is a done task with empty text", () => {
    expect(readList([text("- [x]")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "", depth: 0, ordered: false, task: "done" }],
      },
      next: 1,
    });
  });

  test("[ ] at the end of the line is an open task with empty text", () => {
    expect(readList([text("- [ ]")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "", depth: 0, ordered: false, task: "open" }],
      },
      next: 1,
    });
  });

  test("a checkbox after extra spaces is not a task, since rest starts with a space", () => {
    expect(readList([text("-   [ ]  a  ")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "[ ]  a", depth: 0, ordered: false, task: "none" }],
      },
      next: 1,
    });
  });

  test("the text after a checkbox is trimmed", () => {
    expect(readList([text("- [ ]    a  ")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a", depth: 0, ordered: false, task: "open" }],
      },
      next: 1,
    });
  });

  test("a checkbox is read on a later item too", () => {
    expect(readList([text("- a"), text("- [x] b")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [
          { text: "a", depth: 0, ordered: false, task: "none" },
          { text: "b", depth: 0, ordered: false, task: "done" },
        ],
      },
      next: 2,
    });
  });

  test("an indent-2 text line continues the item before, after a newline", () => {
    expect(readList([text("- a"), text("  b")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a\nb", depth: 0, ordered: false, task: "none" }],
      },
      next: 2,
    });
  });

  test("a tab-indented text line continues the item before", () => {
    expect(readList([text("- a"), text("\tb")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a\nb", depth: 0, ordered: false, task: "none" }],
      },
      next: 2,
    });
  });

  test("a continuation is trimmed", () => {
    expect(readList([text("- a"), text("      b   ")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a\nb", depth: 0, ordered: false, task: "none" }],
      },
      next: 2,
    });
  });

  test("several continuations append to the last item, in order", () => {
    expect(readList([text("- a"), text("- b"), text("  c"), text("  d")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [
          { text: "a", depth: 0, ordered: false, task: "none" },
          { text: "b\nc\nd", depth: 0, ordered: false, task: "none" },
        ],
      },
      next: 4,
    });
  });

  test("a continuation keeps the task of its item", () => {
    expect(readList([text("- [ ] a"), text("  b")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a\nb", depth: 0, ordered: false, task: "open" }],
      },
      next: 2,
    });
  });

  test("a one-space indented text line ends the list", () => {
    expect(readList([text("- a"), text(" b")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a", depth: 0, ordered: false, task: "none" }],
      },
      next: 1,
    });
  });

  test("an empty line ends the list", () => {
    expect(readList([text("- a"), text(""), text("- b")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a", depth: 0, ordered: false, task: "none" }],
      },
      next: 1,
    });
  });

  test("a whitespace-only line ends the list, even when indented", () => {
    expect(readList([text("- a"), text("   "), text("  b")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a", depth: 0, ordered: false, task: "none" }],
      },
      next: 1,
    });
  });

  test("an indented code line ends the list", () => {
    const lines: VisibleLine[] = [text("- a"), { kind: "code", text: "  b", fence: "inside" }];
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

  test("a code line whose text is a marker ends the list", () => {
    const lines: VisibleLine[] = [text("- a"), { kind: "code", text: "- b", fence: "inside" }];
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

  test("a text line at indent 0 with no marker ends the list", () => {
    expect(readList([text("- a"), text("# h")], { start: 0 })).toEqual({
      block: {
        kind: "list",
        ordered: false,
        start: 1,
        items: [{ text: "a", depth: 0, ordered: false, task: "none" }],
      },
      next: 1,
    });
  });
});
