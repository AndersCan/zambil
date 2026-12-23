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
  const next = nextLines(lines);
  const inList = linesInLists(lines);
  // The line that ends the comment that is open at the start of a line.
  let openUntil: number | undefined;
  // What the lines above, back to the last blank one, leave open: an HTML block, or a backtick that can start code.
  let isInHtml = false;
  let isMaybeInCode = false;
  for (const [index, line] of lines.entries()) {
    if (line.kind === "code") {
      if (openUntil === index) openUntil = undefined;
      isMaybeInCode = false;
      isInHtml = false;
      continue;
    }
    const { text } = line;
    if (text.trim() === "") {
      isMaybeInCode = false;
      isInHtml = false;
    }
    const found: CodeSpan[] = [];
    let from = 0;
    if (openUntil !== undefined) {
      from = openUntil === index ? text.indexOf(closing) + closing.length : text.length;
      found.push({ start: 0, end: from });
      if (openUntil === index) openUntil = undefined;
    }
    const openable = options.indentedCode.has(index) ? "" : withoutCode(text);
    const firstTick = openable.indexOf("`");
    let start = openable.indexOf(opening, from);
    while (start !== -1) {
      const isAfterTick = isMaybeInCode || (firstTick !== -1 && firstTick < start);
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
    if (firstTick !== -1) isMaybeInCode = true;
    if (tagPattern.test(text)) isInHtml = true;
    if (found.length > 0) spans.set(index, found);
  }
  return spans;
}
