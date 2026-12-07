/**
 * Adds emphasis tags to HTML-escaped text that holds no code, link or tag. Passes run in the order
 * `**`, `__`, `~~`, `==`, `*`, `_`, each on the output of the one before, so a caller passes raw
 * escaped text and gets the tagged text back. A marker with no valid pair stays as text.
 */
export function renderEmphasis(html: string): string {
  let result = html;
  for (const rule of EMPHASIS_RULES) {
    result = emphasizePass(result, rule);
  }
  return result;
}

interface EmphasisRule {
  marker: string;
  tag: string;
  boundary: "word" | "free";
}

interface DelimiterRun {
  start: number;
  end: number;
}

const EMPHASIS_RULES: readonly EmphasisRule[] = [
  { marker: "**", tag: "strong", boundary: "free" },
  { marker: "__", tag: "strong", boundary: "word" },
  { marker: "~~", tag: "del", boundary: "free" },
  { marker: "==", tag: "mark", boundary: "free" },
  { marker: "*", tag: "em", boundary: "free" },
  { marker: "_", tag: "em", boundary: "word" },
];

const WORD_CHARACTER = /[\p{L}\p{N}]/u;
const EDGE_BLANK = /^[ \t]|[ \t]$/;

function emphasizePass(text: string, rule: EmphasisRule): string {
  const runs = findDelimiterRuns(text, { marker: rule.marker });
  let output = "";
  let cursor = 0;
  /** `pending` is the run waiting for a closer. A run that fails to pair becomes the next pending run; a pair consumes both runs. */
  let pending: DelimiterRun | undefined;
  for (const run of runs) {
    if (pending === undefined) {
      pending = run;
      continue;
    }
    const open = delimiterPiece(pending, { length: rule.marker.length, side: "open" });
    const close = delimiterPiece(run, { length: rule.marker.length, side: "close" });
    const content = text.slice(open.end, close.start);
    const isPair = canOpen(text, { run: open, rule }) && canClose(text, { run: close, rule });
    if (!isPair || !isValidContent(content)) {
      pending = run;
      continue;
    }
    const before = text.slice(cursor, open.start);
    const openTag = `<${rule.tag}>`;
    const closeTag = `</${rule.tag}>`;
    output += `${before}${openTag}${content}${closeTag}`;
    cursor = close.end;
    pending = undefined;
  }
  return output + text.slice(cursor);
}

interface DelimiterPieceOptions {
  length: number;
  side: "open" | "close";
}

/** The `**` pass takes the two characters of a `***` run that touch the content, so the single `*` stays outside as the `*` pass's marker. */
function delimiterPiece(run: DelimiterRun, options: DelimiterPieceOptions): DelimiterRun {
  const { length, side } = options;
  if (side === "open") {
    return { start: run.end - length, end: run.end };
  }
  return { start: run.start, end: run.start + length };
}

interface FindDelimiterRunsOptions {
  marker: string;
}

function findDelimiterRuns(text: string, options: FindDelimiterRunsOptions): DelimiterRun[] {
  const { marker } = options;
  const character = marker.charAt(0);
  const runs: DelimiterRun[] = [];
  /** Each match is a maximal run of one repeated character. A run is kept when it is as long as the marker, or when a two-character marker meets a run of three. */
  for (const match of text.matchAll(/(.)\1*/gs)) {
    const [run, repeated] = match;
    const isTripleForDouble = marker.length === 2 && run.length === 3;
    const fitsMarker = run.length === marker.length || isTripleForDouble;
    if (repeated !== character || !fitsMarker) {
      continue;
    }
    const start = match.index;
    runs.push({ start, end: start + run.length });
  }
  return runs;
}

interface BoundaryCheckOptions {
  run: DelimiterRun;
  rule: EmphasisRule;
}

function canOpen(text: string, options: BoundaryCheckOptions): boolean {
  const { run, rule } = options;
  return rule.boundary === "free" || !WORD_CHARACTER.test(text.charAt(run.start - 1));
}

function canClose(text: string, options: BoundaryCheckOptions): boolean {
  const { run, rule } = options;
  return rule.boundary === "free" || !WORD_CHARACTER.test(text.charAt(run.end));
}

function isValidContent(content: string): boolean {
  return !EDGE_BLANK.test(content);
}
