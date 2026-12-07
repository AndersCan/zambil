import type { Align, BlockRead } from "./block.ts";
import type { VisibleLine } from "@zambil/core/scan-visible-lines";

/** Where to start reading: the index of the first line. */
export interface ReadTableOptions {
  start: number;
}

type TextLine = Extract<VisibleLine, { kind: "text" }>;

const delimiterCellPattern = /^:?-+:?$/;
const unescapedPipe = /(?<!\\)\|/;

/**
 * Reads a table whose header is at `lines[options.start]`, or returns `undefined` when none starts there.
 * Rows end at the first line that is code, blank or has no `|`; short rows are padded and long ones cut to the
 * header width.
 */
export function readTable(
  lines: readonly VisibleLine[],
  options: ReadTableOptions,
): BlockRead | undefined {
  const headerLine = lines[options.start];
  const delimiterLine = lines[options.start + 1];
  if (headerLine === undefined || delimiterLine === undefined) return undefined;
  if (!isPipeLine(headerLine) || delimiterLine.kind !== "text") return undefined;
  const header = splitCells(headerLine.text);
  const delimiterCells = splitCells(delimiterLine.text);
  if (delimiterCells.length !== header.length || !delimiterCells.every(isDelimiterCell)) {
    return undefined;
  }
  const align = delimiterCells.map(alignOf);
  const rows: string[][] = [];
  let next = options.start + 2;
  for (const line of lines.slice(options.start + 2)) {
    if (!isPipeLine(line)) break;
    rows.push(fitCells(splitCells(line.text), { width: header.length }));
    next += 1;
  }
  return { block: { kind: "table", header, align, rows }, next };
}

function isPipeLine(line: VisibleLine): line is TextLine {
  return line.kind === "text" && line.text.includes("|");
}

function splitCells(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  const endsWithPipe = trimmed.endsWith("|") && !trimmed.endsWith("\\|");
  if (endsWithPipe) trimmed = trimmed.slice(0, -1);
  return trimmed.split(unescapedPipe).map((cell) => cell.trim().replaceAll("\\|", "|"));
}

function isDelimiterCell(cell: string): boolean {
  return delimiterCellPattern.test(cell);
}

function alignOf(cell: string): Align {
  const startsWithColon = cell.startsWith(":");
  const endsWithColon = cell.endsWith(":");
  if (startsWithColon && endsWithColon) return "center";
  if (startsWithColon) return "left";
  if (endsWithColon) return "right";
  return "none";
}

interface FitCellsOptions {
  width: number;
}

function fitCells(cells: string[], options: FitCellsOptions): string[] {
  const fitted = cells.slice(0, options.width);
  while (fitted.length < options.width) fitted.push("");
  return fitted;
}
