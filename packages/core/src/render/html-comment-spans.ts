import type { CodeSpan } from "../properties/code-spans.ts";
import type { VisibleLine } from "../properties/scan-visible-lines.ts";

const opening = "<!--";
const closing = "-->";

const listItemPattern = /^\s*(?:[-+*]|\d{1,9}[.)])(?:\s|$)/;
/** A quote, a heading, or a line with a `|`, which can be a table row: a comment that starts in one ends with it. */
const ownBlockPattern = /^\s*(?:>|#{1,6}(?:\s|$))|\|/;
/** The start of an HTML block, such as `<details>`. The block ends at a blank line, also inside a comment. */
const tagPattern = /^\s*<\/?[a-z]/i;
/** A line that ends the paragraph before it: a thematic break, a setext underline or an HTML tag. */
const breakPattern = /^\s*(?:(?:[-*_=][ \t]*)+$|<)/;
const headingPattern = /^ {0,3}#{1,6}(?:[ \t]|$)/;
/** A comment that is a block of its own. */
const commentPattern = /^ {0,3}(?:> ? {0,3})*<!--/;
/** A line of `=` or one or two `-`: an underline, unless it goes on with a quote or an item. */
const underlinePattern = /^ {0,3}(?:=+|-{1,2})[ \t]*$/;
const dividerPattern = /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const quotePattern = /^ {0,3}>/;
/** An item with text, indented 0-3 spaces, marked `-`, `+`, `*` or number 1. */
const bulletOrOnePattern = /^ {0,3}(?:[-+*]|1[.)])[ \t]+\S/;
/** An item with another number, indented 0-3 spaces. */
const otherNumberPattern = /^ {0,3}(?!1[.)])\d{1,9}[.)][ \t]+\S/;
const itemMarkerPattern = /^\s*(?:[-+*]|\d{1,9}[.)])[ \t]+/;
/** A line that is in a quote but leaves no paragraph open in it. */
const quoteEndPattern = /^ {0,3}>[ \t]*(?:$|#{1,6}(?:[ \t]|$))/;

/** For each line, the first line from there on that has the end of a comment, and the first that is not in the same paragraph. */
interface NextLines {
  closing: Map<number, number>;
  paragraphEnd: Map<number, number>;
}

function endsParagraph(line: VisibleLine): boolean {
  if (line.kind === "code" || line.text.trim() === "") return true;
  return [listItemPattern, ownBlockPattern, breakPattern].some((pattern) =>
    pattern.test(line.text),
  );
}

/**
 * The indexes of the lines where a backtick cannot pair with one above: the first line, a heading, a line after a
 * blank, code or heading line, an item with text marked `-`, `+`, `*` or 1, a quote after a line that is not a quote, and an unindented item with another number
 * if the first rule holds or an item is above it with no blank, code or heading line between.
 */
function inlineStarts(lines: readonly VisibleLine[]): Set<number> {
  const starts = new Set<number>();
  let afterBreak = true;
  // How far the text of the open item is indented; 0 when no item is open.
  let itemIndent = 0;
  // A quote paragraph is open: the line above is in it, or goes on with it without a `>`.
  let inQuote = false;
  for (const [index, line] of lines.entries()) {
    if (line.kind === "code" || line.text.trim() === "") {
      afterBreak = true;
      itemIndent = 0;
      inQuote = false;
      continue;
    }
    const { text } = line;
    const isHeading = headingPattern.test(text);
    const isBulletOrOne = bulletOrOnePattern.test(text);
    const isNumberAfterItem: boolean =
      otherNumberPattern.test(text) && text.search(/\S/) < itemIndent;
    // A quote starts a block unless the line above is a quote too: then both are one block.
    const isQuote = quotePattern.test(text);
    const isQuoteStart: boolean = isQuote && !inQuote;
    const isComment = commentPattern.test(text);
    const isStart: boolean =
      isHeading || afterBreak || isBulletOrOne || isNumberAfterItem || isQuoteStart || isComment;
    if (isStart) starts.add(index);
    const isUnderline: boolean =
      underlinePattern.test(text) && !afterBreak && itemIndent === 0 && !inQuote;
    const endsBlock: boolean =
      isHeading || isUnderline || dividerPattern.test(text) || quoteEndPattern.test(text);
    inQuote = isQuote
      ? !quoteEndPattern.test(text)
      : inQuote && !isStart && !breakPattern.test(text);
    afterBreak = endsBlock;
    if (endsBlock) itemIndent = 0;
    else if (isStart) itemIndent = itemMarkerPattern.exec(text)?.[0].length ?? itemIndent;
  }
  return starts;
}

function nextLines(lines: readonly VisibleLine[]): NextLines {
  const next: NextLines = { closing: new Map(), paragraphEnd: new Map() };
  for (let at = lines.length - 1; at >= 0; at--) {
    const line = lines[at];
    if (line === undefined) continue;
    const closes = line.text.includes(closing) ? at : next.closing.get(at + 1);
    const ends = endsParagraph(line) ? at : next.paragraphEnd.get(at + 1);
    if (closes !== undefined) next.closing.set(at, closes);
    if (ends !== undefined) next.paragraphEnd.set(at, ends);
  }
  return next;
}

/** Where a run of backticks ends. */
interface RunEnd {
  line: number;
  end: number;
}

/** For each line, the end of the next run of the same length in the same block, by where a run starts. */
function runClosers(
  lines: readonly VisibleLine[],
  options: RunClosersOptions,
): Map<number, RunEnd>[] {
  const closers: Map<number, RunEnd>[] = lines.map(() => new Map());
  let below = new Map<number, RunEnd>();
  for (let at = lines.length - 1; at >= 0; at--) {
    const line = lines[at];
    if (line === undefined) continue;
    const isBreak: boolean = line.kind === "code" || line.text.trim() === "";
    if (isBreak) {
      below = new Map();
      continue;
    }
    const runs = options.indentedCode.has(at) ? [] : [...line.text.matchAll(/`+/g)];
    for (const run of runs.toReversed()) {
      const { length } = run[0];
      const closer = below.get(length);
      if (closer !== undefined) closers[at]?.set(run.index, closer);
      below.set(length, { line: at, end: run.index + length });
    }
    if (options.starts.has(at)) below = new Map();
  }
  return closers;
}

interface RunClosersOptions {
  indentedCode: ReadonlySet<number>;
  starts: ReadonlySet<number>;
}

/** The indexes of the lines that can be in a list. A list goes on until text that is not indented follows a blank line. */
function linesInLists(lines: readonly VisibleLine[]): Set<number> {
  const inList = new Set<number>();
  let isOpen = false;
  let isAfterBlank = true;
  for (const [index, line] of lines.entries()) {
    if (line.kind === "text") {
      if (listItemPattern.test(line.text)) isOpen = true;
      else if (isAfterBlank && /^\S/.test(line.text)) isOpen = false;
    }
    isAfterBlank = line.text.trim() === "";
    if (isOpen) inList.add(index);
  }
  return inList;
}

/** How far a comment that starts on a line can go: to the end of the line, of the paragraph, or anywhere. */
type Reach = "line" | "paragraph" | "any";

interface ReachOptions {
  start: number;
  isInList: boolean;
  isInHtml: boolean;
}

interface StartsBlockOptions {
  start: number;
}

/** Whether a comment is the first thing on its line, so that it does not belong to the paragraph before it. */
function startsBlock(text: string, options: StartsBlockOptions): boolean {
  return options.start <= 3 && /^ *$/.test(text.slice(0, options.start));
}

/**
 * Only a comment at the start of a line outside a list can hold blank lines and other blocks. In a list, a quote, a
 * table or a heading, the end of the block that holds a comment is not known here, so it must end on its line. A
 * comment that is too short leaves a link in it active, but one that is too long would lose a real link.
 */
function reachOf(text: string, options: ReachOptions): Reach {
  const { start, isInList, isInHtml } = options;
  const isIndented = start > 0;
  if (isInList && isIndented) return "line";
  if (startsBlock(text, { start })) return isInHtml ? "paragraph" : "any";
  return ownBlockPattern.test(text) ? "line" : "paragraph";
}

/** The indexes of the lines in a code block indented by four spaces: a `<!--` there is code. */
export interface HtmlCommentSpansOptions {
  indentedCode: ReadonlySet<number>;
}

/**
 * The parts of each line that are in an HTML comment, `<!-- ... -->`, by the index of the line. The first `-->` ends
 * it, also one in a code block. A comment that is never closed is text.
 */
export function htmlCommentSpans(
  lines: readonly VisibleLine[],
  options: HtmlCommentSpansOptions,
): Map<number, CodeSpan[]> {
  const spans = new Map<number, CodeSpan[]>();
  if (!lines.some((line) => line.kind === "text" && line.text.includes(opening))) return spans;
  const closers = runClosers(lines, { ...options, starts: inlineStarts(lines) });
  const next = nextLines(lines);
  const inList = linesInLists(lines);
  // The line that ends the comment that is open at the start of a line.
  let openUntil: number | undefined;
  // The end of the last inline code span, which can be on a later line.
  let code: RunEnd = { line: -1, end: 0 };
  // The lines above, back to the last blank one, leave an HTML block open.
  let isInHtml = false;
  for (const [index, line] of lines.entries()) {
    if (line.kind === "code") {
      if (openUntil === index) openUntil = undefined;
      isInHtml = false;
      continue;
    }
    const { text } = line;
    if (text.trim() === "") isInHtml = false;
    const found: CodeSpan[] = [];
    let from = 0;
    if (openUntil !== undefined) {
      from = openUntil === index ? text.indexOf(closing) + closing.length : text.length;
      found.push({ start: 0, end: from });
      if (openUntil === index) openUntil = undefined;
    }
    if (code.line === index) from = Math.max(from, code.end);
    const isCode = options.indentedCode.has(index) || code.line > index;
    // The leftmost of a code span and a comment wins, as in CommonMark.
    for (const mark of isCode ? [] : text.matchAll(/`+|<!--/g)) {
      const start = mark.index;
      if (start < from) continue;
      if (mark[0] !== opening) {
        const closer = closers[index]?.get(start);
        if (closer === undefined) continue;
        code = closer;
        if (closer.line !== index) break;
        from = closer.end;
        continue;
      }
      const close = text.indexOf(closing, start + 2);
      if (close === -1) {
        const reach = reachOf(text, { start, isInList: inList.has(index), isInHtml });
        const last = reach === "line" ? undefined : next.closing.get(index + 1);
        const paragraphEnd = next.paragraphEnd.get(index + 1) ?? lines.length;
        const isReached = reach === "any" || (last ?? paragraphEnd) < paragraphEnd;
        if (last === undefined || !isReached) continue;
        found.push({ start, end: text.length });
        openUntil = last;
        break;
      }
      from = close + closing.length;
      found.push({ start, end: from });
    }
    if (tagPattern.test(text)) isInHtml = true;
    if (found.length > 0) spans.set(index, found);
  }
  return spans;
}
