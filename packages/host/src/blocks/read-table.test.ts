import { describe, expect, test } from "vite-plus/test";
import { readTable } from "./read-table.ts";
import type { VisibleLine } from "@zambil/core/scan-visible-lines";

function text(line: string): VisibleLine {
  return { kind: "text", text: line };
}

describe("readTable", () => {
  test("reads a header, delimiter and rows into a table", () => {
    const lines = [text("| a | b |"), text("|---|---|"), text("| 1 | 2 |"), text("| 3 | 4 |")];
    expect(readTable(lines, { start: 0 })).toEqual({
      block: {
        kind: "table",
        header: ["a", "b"],
        align: ["none", "none"],
        rows: [
          ["1", "2"],
          ["3", "4"],
        ],
      },
      next: 4,
    });
  });

  test("a table with no rows has next after the delimiter", () => {
    const lines = [text("| a |"), text("|---|"), text("after")];
    expect(readTable(lines, { start: 0 })).toEqual({
      block: { kind: "table", header: ["a"], align: ["none"], rows: [] },
      next: 2,
    });
  });

  test("a header with no outer pipes reads its cells", () => {
    const lines = [text("a | b"), text("--- | ---"), text("1 | 2")];
    expect(readTable(lines, { start: 0 })).toEqual({
      block: {
        kind: "table",
        header: ["a", "b"],
        align: ["none", "none"],
        rows: [["1", "2"]],
      },
      next: 3,
    });
  });

  test("an escaped trailing pipe is not dropped as an outer pipe", () => {
    const lines = [text("| a \\|"), text("|---|")];
    expect(readTable(lines, { start: 0 })).toEqual({
      block: { kind: "table", header: ["a |"], align: ["none"], rows: [] },
      next: 2,
    });
  });

  test("a text line with no pipe ends the rows before later rows", () => {
    const lines = [text("| a |"), text("|---|"), text("no pipe here"), text("| 1 |")];
    expect(readTable(lines, { start: 0 })).toEqual({
      block: { kind: "table", header: ["a"], align: ["none"], rows: [] },
      next: 2,
    });
  });

  test("a start index on a non-table line is not a table", () => {
    const lines = [text("intro"), text("| a |"), text("|---|")];
    expect(readTable(lines, { start: 0 })).toEqual(undefined);
  });

  test("a negative start is not a table", () => {
    const lines = [text("| a |"), text("|---|")];
    expect(readTable(lines, { start: -1 })).toEqual(undefined);
  });

  test("an empty line list is not a table", () => {
    expect(readTable([], { start: 0 })).toEqual(undefined);
  });

  test("a delimiter cell with a stray character is not a table", () => {
    const lines = [text("| a | b |"), text("|---|-x-|")];
    expect(readTable(lines, { start: 0 })).toEqual(undefined);
  });
});
