/** One line of a diff: in both texts, only in the first (`removed`), or only in the second (`added`). */
export interface DiffLine {
  kind: "same" | "removed" | "added";
  text: string;
}

/** The text to compare `before` with. */
export interface LineDiffOptions {
  after: string;
}

/** Above this many line pairs (lines of `before` times lines of `after`) the diff is not searched. */
export const maxDiffPairs = 4_000_000;

/**
 * The line diff of `before` against `options.after`, as a walk over the longest common subsequence of
 * their lines. Above `maxDiffPairs` it gives all removed lines, then all added lines, without searching.
 */
export function lineDiff(before: string, options: LineDiffOptions): DiffLine[] {
  const beforeLines = splitLines(before);
  const afterLines = splitLines(options.after);
  if (beforeLines.length * afterLines.length > maxDiffPairs) {
    return [
      ...toLines("removed", { lines: beforeLines }),
      ...toLines("added", { lines: afterLines }),
    ];
  }
  const table = suffixCommonTable(beforeLines, { after: afterLines });
  return walkDiff(beforeLines, { after: afterLines, table });
}

function splitLines(text: string): string[] {
  if (text === "") {
    return [];
  }
  const normalized = text.replace(/\r\n/g, "\n");
  const body = normalized.endsWith("\n") ? normalized.slice(0, -1) : normalized;
  return body.split("\n");
}

interface ToLinesOptions {
  lines: string[];
}

function toLines(kind: "removed" | "added", options: ToLinesOptions): DiffLine[] {
  const result: DiffLine[] = [];
  for (const text of options.lines) {
    result.push({ kind, text });
  }
  return result;
}

interface SuffixCommonTableOptions {
  after: string[];
}

/** Cell (beforeIndex, afterIndex) holds the length of the longest common subsequence of the lines from there on. */
function suffixCommonTable(before: string[], options: SuffixCommonTableOptions): Uint32Array {
  const after = options.after;
  const width = after.length + 1;
  const table = new Uint32Array((before.length + 1) * width);
  for (let beforeIndex = before.length - 1; beforeIndex >= 0; beforeIndex--) {
    for (let afterIndex = after.length - 1; afterIndex >= 0; afterIndex--) {
      const diagonal = cellAt(table, { index: (beforeIndex + 1) * width + afterIndex + 1 });
      const down = cellAt(table, { index: (beforeIndex + 1) * width + afterIndex });
      const right = cellAt(table, { index: beforeIndex * width + afterIndex + 1 });
      const isSame = before[beforeIndex] === after[afterIndex];
      table[beforeIndex * width + afterIndex] = isSame ? diagonal + 1 : Math.max(down, right);
    }
  }
  return table;
}

interface WalkDiffOptions {
  after: string[];
  table: Uint32Array;
}

function walkDiff(before: string[], options: WalkDiffOptions): DiffLine[] {
  const after = options.after;
  const table = options.table;
  const width = after.length + 1;
  const lines: DiffLine[] = [];
  let beforeIndex = 0;
  let afterIndex = 0;
  while (beforeIndex < before.length || afterIndex < after.length) {
    const beforeLine = before[beforeIndex];
    const afterLine = after[afterIndex];
    const isSame = beforeLine !== undefined && afterLine !== undefined && beforeLine === afterLine;
    const skipsBefore =
      beforeLine !== undefined &&
      (afterLine === undefined ||
        cellAt(table, { index: (beforeIndex + 1) * width + afterIndex }) >=
          cellAt(table, { index: beforeIndex * width + afterIndex + 1 }));
    if (isSame) {
      lines.push({ kind: "same", text: beforeLine });
      beforeIndex++;
      afterIndex++;
    } else if (skipsBefore) {
      lines.push({ kind: "removed", text: beforeLine });
      beforeIndex++;
    } else if (afterLine !== undefined) {
      lines.push({ kind: "added", text: afterLine });
      afterIndex++;
    }
  }
  return lines;
}

interface CellAtOptions {
  index: number;
}

// Every index passed is inside the table, so the fallback never applies.
function cellAt(table: Uint32Array, options: CellAtOptions): number {
  return table[options.index] ?? 0;
}
