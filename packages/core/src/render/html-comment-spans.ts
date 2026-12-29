import { codeSpans } from "../properties/code-spans.ts";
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
const quotePattern = /^ {0,3}>/;
/** An item with text, indented 0-3 spaces, marked `-`, `+`, `*` or number 1. */
const bulletOrOnePattern = /^ {0,3}(?:[-+*]|1[.)])[ \t]+\S/;
/** An unindented item with another number. */
const otherNumberPattern = /^(?!1[.)])\d{1,9}[.)][ \t]+\S/;

/** For each line, the first line from there on that has the end of a comment, the first that is not in the same paragraph, and the backtick run lengths from there on. */
interface NextLines {
  closing: Map<number, number>;
  paragraphEnd: Map<number, number>;
  ticks: Map<number, Set<number>>;
}

function endsParagraph(line: VisibleLine): boolean {
  if (line.kind === "code" || line.text.trim() === "") return true;
  return [listItemPattern, ownBlockPattern, breakPattern].some((pattern) =>
    pattern.test(line.text),
  );
}

/** The lengths of the runs of backticks in a text. */
function tickLengths(text: string): Set<number> {
  return new Set([...text.matchAll(/`+/g)].map((run) => run[0].length));
}

/**
 * The indexes of the lines where a backtick cannot pair with one above: the first line, a heading, a line after a
 * blank, code or heading line, an item with text marked `-`, `+`, `*` or 1, a quote after a line that is not a quote, and an unindented item with another number
 * if the first rule holds or an item is above it with no blank, code or heading line between.
 */
function inlineStarts(lines: readonly VisibleLine[]): Set<number> {
  const starts = new Set<number>();
  let afterBreak = true;
  let itemOpen = false;
  let afterQuote = false;
  for (const [index, line] of lines.entries()) {
    if (line.kind === "code" || line.text.trim() === "") {
      afterBreak = true;
      itemOpen = false;
      afterQuote = false;
      continue;
    }
    const { text } = line;
    const isHeading = headingPattern.test(text);
    const isBulletOrOne = bulletOrOnePattern.test(text);
    const isNumberAfterItem = otherNumberPattern.test(text) && itemOpen;
    // A quote starts a block unless the line above is a quote too: then both are one block.
    const isQuote = quotePattern.test(text);
    const isQuoteStart = isQuote && !afterQuote;
    const isStart = isHeading || afterBreak || isBulletOrOne || isNumberAfterItem || isQuoteStart;
    if (isStart) starts.add(index);
    afterQuote = isQuote;
    afterBreak = isHeading;
    if (isHeading) itemOpen = false;
    else if (listItemPattern.test(text)) itemOpen = true;
  }
  return starts;
}

interface NextLinesOptions {
  indentedCode: ReadonlySet<number>;
  starts: ReadonlySet<number>;
}

function nextLines(lines: readonly VisibleLine[], options: NextLinesOptions): NextLines {
  const { indentedCode, starts } = options;
  const next: NextLines = { closing: new Map(), paragraphEnd: new Map(), ticks: new Map() };
  for (let at = lines.length - 1; at >= 0; at--) {
    const line = lines[at];
    if (line === undefined) continue;
    const closes = line.text.includes(closing) ? at : next.closing.get(at + 1);
    const ends = endsParagraph(line) ? at : next.paragraphEnd.get(at + 1);
    if (closes !== undefined) next.closing.set(at, closes);
    if (ends !== undefined) next.paragraphEnd.set(at, ends);
    // A blank line or a code block ends the run of lines that a backtick can pair with.
    const endsBlock = line.kind === "code" || line.text.trim() === "";
    const own =
      endsBlock || indentedCode.has(at) ? new Set<number>() : tickLengths(withoutCode(line.text));
    const below = starts.has(at + 1) ? undefined : next.ticks.get(at + 1);
    next.ticks.set(at, endsBlock ? own : new Set([...own, ...(below ?? [])]));
  }
  return next;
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

/** The text with a space for each character of its inline code, so that a `<!--` in code opens no comment. */
function withoutCode(text: string): string {
  let result = "";
  let from = 0;
  for (const { start, end } of codeSpans(text)) {
    result += text.slice(from, start) + " ".repeat(end - start);
    from = end;
  }
  return result + text.slice(from);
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
  const starts = inlineStarts(lines);
  const next = nextLines(lines, { indentedCode: options.indentedCode, starts });
  const inList = linesInLists(lines);
  // The line that ends the comment that is open at the start of a line.
  let openUntil: number | undefined;
  // What the lines above, back to the last blank one, leave open: an HTML block, or the lengths of backtick runs that can start code.
  let isInHtml = false;
  let openTicks = new Set<number>();
  for (const [index, line] of lines.entries()) {
    if (line.kind === "code") {
      if (openUntil === index) openUntil = undefined;
      openTicks = new Set();
      isInHtml = false;
      continue;
    }
    const { text } = line;
    if (text.trim() === "") {
      openTicks = new Set();
      isInHtml = false;
    }
    if (starts.has(index)) openTicks = new Set();
    const found: CodeSpan[] = [];
    let from = 0;
    if (openUntil !== undefined) {
      from = openUntil === index ? text.indexOf(closing) + closing.length : text.length;
      found.push({ start: 0, end: from });
      if (openUntil === index) openUntil = undefined;
    }
    const openable = options.indentedCode.has(index) ? "" : withoutCode(text);
    let start = openable.indexOf(opening, from);
    while (start !== -1) {
      // A backtick run before the mark is code only if a run of the same length comes after it.
      const before = new Set([...openTicks, ...tickLengths(openable.slice(0, start))]);
      const after = new Set([
        ...tickLengths(openable.slice(start + opening.length)),
        ...(starts.has(index + 1) ? [] : (next.ticks.get(index + 1) ?? [])),
      ]);
      const isAfterTick = [...before].some((length) => after.has(length));
      if (isAfterTick && !startsBlock(text, { start })) break;
      const close = text.indexOf(closing, start + 2);
      if (close === -1) {
        const reach = reachOf(text, { start, isInList: inList.has(index), isInHtml });
        const last = reach === "line" ? undefined : next.closing.get(index + 1);
        const paragraphEnd = next.paragraphEnd.get(index + 1) ?? lines.length;
        const isReached = reach === "any" || (last ?? paragraphEnd) < paragraphEnd;
        if (last !== undefined && isReached) {
          found.push({ start, end: text.length });
          openUntil = last;
        }
        break;
      }
      from = close + closing.length;
      found.push({ start, end: from });
      start = openable.indexOf(opening, from);
    }
    if (!options.indentedCode.has(index)) {
      openTicks = new Set([...openTicks, ...tickLengths(openable)]);
    }
    if (tagPattern.test(text)) isInHtml = true;
    if (found.length > 0) spans.set(index, found);
  }
  return spans;
}
