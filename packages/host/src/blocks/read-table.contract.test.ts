import { describe, expect, test } from "vite-plus/test";
import { readTable } from "./read-table.ts";
import type { VisibleLine } from "@zambil/core/scan-visible-lines";

function text(line: string): VisibleLine {
  return { kind: "text", text: line };
}

function code(line: string): VisibleLine {
  return { kind: "code", text: line, fence: "inside" };
}

describe("readTable contract", () => {
  describe("header", () => {
    test("a text header with a pipe, a matching delimiter and a row reads as a table", () => {
      const lines = [text("| a | b |"), text("|---|---|"), text("| 1 | 2 |")];
      expect(readTable(lines, { start: 0 })).toEqual({
        block: { kind: "table", header: ["a", "b"], align: ["none", "none"], rows: [["1", "2"]] },
        next: 3,
      });
    });

    test("a text header without a pipe is not a table", () => {
      const lines = [text("a b"), text("---")];
      expect(readTable(lines, { start: 0 })).toEqual(undefined);
    });

    test("a header that is a code line is not a table", () => {
      const lines = [code("| a |"), text("|---|")];
      expect(readTable(lines, { start: 0 })).toEqual(undefined);
    });

    test("a start index past the last line is not a table", () => {
      const lines = [text("| a |"), text("|---|")];
      expect(readTable(lines, { start: 2 })).toEqual(undefined);
    });

    test("start selects the header line, and the table is read from there", () => {
      const lines = [text("intro"), text("| a |"), text("| --- |"), text("| 1 |")];
      expect(readTable(lines, { start: 1 })).toEqual({
        block: { kind: "table", header: ["a"], align: ["none"], rows: [["1"]] },
        next: 4,
      });
    });
  });

  describe("delimiter", () => {
    test("a header with no delimiter line after it is not a table", () => {
      const lines = [text("| a |")];
      expect(readTable(lines, { start: 0 })).toEqual(undefined);
    });

    test("a delimiter line that is a code line is not a table", () => {
      const lines = [text("| a |"), code("|---|")];
      expect(readTable(lines, { start: 0 })).toEqual(undefined);
    });

    test("a delimiter with a cell that does not match the pattern is not a table", () => {
      const badDelimiters = ["| x |", "| : |", "| - - |", "| |", "| :: |"];
      for (const delimiter of badDelimiters) {
        const lines = [text("| a |"), text(delimiter)];
        expect(readTable(lines, { start: 0 })).toEqual(undefined);
      }
    });

    test("a delimiter with a different cell count from the header is not a table", () => {
      const wider = [text("| a | b |"), text("| --- |")];
      const narrower = [text("| a |"), text("| --- | --- |")];
      expect(readTable(wider, { start: 0 })).toEqual(undefined);
      expect(readTable(narrower, { start: 0 })).toEqual(undefined);
    });

    test("spaces around delimiter cells are allowed", () => {
      const lines = [text("| a | b |"), text("|  :-:  |  --:  |"), text("| 1 | 2 |")];
      expect(readTable(lines, { start: 0 })).toEqual({
        block: {
          kind: "table",
          header: ["a", "b"],
          align: ["center", "right"],
          rows: [["1", "2"]],
        },
        next: 3,
      });
    });
  });

  describe("cells", () => {
    test("the line is trimmed before its outer pipes are dropped", () => {
      const lines = [text("   | a | b |   "), text("|---|---|"), text("| 1 | 2 |")];
      expect(readTable(lines, { start: 0 })).toEqual({
        block: { kind: "table", header: ["a", "b"], align: ["none", "none"], rows: [["1", "2"]] },
        next: 3,
      });
    });

    test("each cell is trimmed", () => {
      const lines = [text("|  a  |b|"), text("|---|---|"), text("| 1 | 2 |")];
      expect(readTable(lines, { start: 0 })).toEqual({
        block: { kind: "table", header: ["a", "b"], align: ["none", "none"], rows: [["1", "2"]] },
        next: 3,
      });
    });

    test("outer pipes are optional", () => {
      const lines = [text("a | b"), text(":-- | --:"), text("1 | 2")];
      expect(readTable(lines, { start: 0 })).toEqual({
        block: { kind: "table", header: ["a", "b"], align: ["left", "right"], rows: [["1", "2"]] },
        next: 3,
      });
    });

    test("an escaped pipe does not split a cell and becomes a pipe", () => {
      const lines = [text("| a \\| b | c |"), text("|---|---|"), text("| 1 | 2 |")];
      expect(readTable(lines, { start: 0 })).toEqual({
        block: {
          kind: "table",
          header: ["a | b", "c"],
          align: ["none", "none"],
          rows: [["1", "2"]],
        },
        next: 3,
      });
    });

    test("an empty cell between two pipes is kept as an empty string", () => {
      const lines = [text("| a || b |"), text("| --- | --- | --- |"), text("| 1 | 2 | 3 |")];
      expect(readTable(lines, { start: 0 })).toEqual({
        block: {
          kind: "table",
          header: ["a", "", "b"],
          align: ["none", "none", "none"],
          rows: [["1", "2", "3"]],
        },
        next: 3,
      });
    });
  });

  describe("align", () => {
    test("a colon at the start only is left, at the end only is right, neither is none, for any count of dashes", () => {
      const lines = [text("|a|b|c|"), text("|:-|-:|-|"), text("|1|2|3|")];
      expect(readTable(lines, { start: 0 })).toEqual({
        block: {
          kind: "table",
          header: ["a", "b", "c"],
          align: ["left", "right", "none"],
          rows: [["1", "2", "3"]],
        },
        next: 3,
      });
    });

    test("colons at both ends are center for any count of dashes", () => {
      const lines = [text("|a|b|c|d|"), text("|:---:|:---|---:|--|"), text("|1|2|3|4|")];
      expect(readTable(lines, { start: 0 })).toEqual({
        block: {
          kind: "table",
          header: ["a", "b", "c", "d"],
          align: ["center", "left", "right", "none"],
          rows: [["1", "2", "3", "4"]],
        },
        next: 3,
      });
    });

    test("each delimiter form maps to its alignment", () => {
      const lines = [text("|a|b|c|d|"), text("|:-:|:--|--:|---|"), text("|1|2|3|4|")];
      expect(readTable(lines, { start: 0 })).toEqual({
        block: {
          kind: "table",
          header: ["a", "b", "c", "d"],
          align: ["center", "left", "right", "none"],
          rows: [["1", "2", "3", "4"]],
        },
        next: 3,
      });
    });
  });

  describe("rows", () => {
    test("a row with fewer cells than the header is padded with empty strings", () => {
      const lines = [text("| a | b | c |"), text("|---|---|---|"), text("| 1 |")];
      expect(readTable(lines, { start: 0 })).toEqual({
        block: {
          kind: "table",
          header: ["a", "b", "c"],
          align: ["none", "none", "none"],
          rows: [["1", "", ""]],
        },
        next: 3,
      });
    });

    test("a row with more cells than the header drops the extra cells", () => {
      const lines = [text("| a | b |"), text("|---|---|"), text("| 1 | 2 | 3 | 4 |")];
      expect(readTable(lines, { start: 0 })).toEqual({
        block: { kind: "table", header: ["a", "b"], align: ["none", "none"], rows: [["1", "2"]] },
        next: 3,
      });
    });

    test("an escaped pipe in a row does not split a cell", () => {
      const lines = [text("| a | b |"), text("|---|---|"), text("| x \\| y | z |")];
      expect(readTable(lines, { start: 0 })).toEqual({
        block: {
          kind: "table",
          header: ["a", "b"],
          align: ["none", "none"],
          rows: [["x | y", "z"]],
        },
        next: 3,
      });
    });

    test("the table ends at a text line with no pipe, and that line is not a row", () => {
      const lines = [
        text("| a | b |"),
        text("|---|---|"),
        text("| 1 | 2 |"),
        text("plain"),
        text("| 3 | 4 |"),
      ];
      expect(readTable(lines, { start: 0 })).toEqual({
        block: { kind: "table", header: ["a", "b"], align: ["none", "none"], rows: [["1", "2"]] },
        next: 3,
      });
    });

    test("the table ends at a blank line, and that line is not a row", () => {
      const lines = [
        text("| a | b |"),
        text("|---|---|"),
        text("| 1 | 2 |"),
        text(""),
        text("| 3 | 4 |"),
      ];
      expect(readTable(lines, { start: 0 })).toEqual({
        block: { kind: "table", header: ["a", "b"], align: ["none", "none"], rows: [["1", "2"]] },
        next: 3,
      });
    });

    test("with no rows, next is the index after the delimiter line", () => {
      const lines = [text("intro"), text("| a |"), text("|---|"), text("after")];
      expect(readTable(lines, { start: 1 })).toEqual({
        block: { kind: "table", header: ["a"], align: ["none"], rows: [] },
        next: 3,
      });
    });

    test("the table ends at a code line, and that line is not a row", () => {
      const lines = [text("| a | b |"), text("|---|---|"), text("| 1 | 2 |"), code("| 3 | 4 |")];
      expect(readTable(lines, { start: 0 })).toEqual({
        block: { kind: "table", header: ["a", "b"], align: ["none", "none"], rows: [["1", "2"]] },
        next: 3,
      });
    });
  });
});
