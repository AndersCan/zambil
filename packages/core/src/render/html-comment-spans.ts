import { codeSpans } from "../properties/code-spans.ts";
import type { CodeSpan } from "../properties/code-spans.ts";
import type { VisibleLine } from "../properties/scan-visible-lines.ts";

const opening = "<!--";
const closing = "-->";

/** For each line, the first line from there on that has the end of a comment, and the first that ends a paragraph. */
interface NextLines {
  closing: Map<number, number>;
  blank: Map<number, number>;
}

function nextLines(lines: readonly VisibleLine[]): NextLines {
  const next: NextLines = { closing: new Map(), blank: new Map() };
  for (let at = lines.length - 1; at >= 0; at--) {
    const line = lines[at];
    const endsParagraph = line?.kind === "code" || line?.text.trim() === "";
    const closes = line?.text.includes(closing) === true ? at : next.closing.get(at + 1);
    const blank = endsParagraph ? at : next.blank.get(at + 1);
    if (closes !== undefined) next.closing.set(at, closes);
    if (blank !== undefined) next.blank.set(at, blank);
  }
  return next;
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

/**
 * The parts of each line that are in an HTML comment, `<!-- ... -->`, by the index of the line. As in
 * CommonMark, a comment that starts in the middle of a paragraph ends in that paragraph, and one at the start of
 * a line can hold blank lines. The first `-->` ends it, also one in a code block. A comment that is never closed is
 * text.
 */
export function htmlCommentSpans(lines: readonly VisibleLine[]): Map<number, CodeSpan[]> {
  const spans = new Map<number, CodeSpan[]>();
  if (!lines.some((line) => line.kind === "text" && line.text.includes(opening))) return spans;
  const next = nextLines(lines);
  // Where the comment that is open at the start of a line ends.
  let openUntil: number | undefined;
  for (const [index, line] of lines.entries()) {
    if (line.kind === "code") {
      if (openUntil === index) openUntil = undefined;
      continue;
    }
    const { text } = line;
    const found: CodeSpan[] = [];
    let from = 0;
    if (openUntil !== undefined) {
      from = openUntil === index ? text.indexOf(closing) + closing.length : text.length;
      found.push({ start: 0, end: from });
      if (openUntil === index) openUntil = undefined;
    }
    const openable = withoutCode(text);
    let start = openable.indexOf(opening, from);
    while (start !== -1) {
      const close = text.indexOf(closing, start + 2);
      if (close === -1) {
        const last = next.closing.get(index + 1);
        const blank = next.blank.get(index + 1) ?? lines.length;
        const isAtLineStart = text.slice(0, start).trim() === "";
        const reachesEnd = isAtLineStart || (last ?? blank) < blank;
        if (last !== undefined && reachesEnd) {
          found.push({ start, end: text.length });
          openUntil = last;
        }
        break;
      }
      from = close + closing.length;
      found.push({ start, end: from });
      start = openable.indexOf(opening, from);
    }
    if (found.length > 0) spans.set(index, found);
  }
  return spans;
}
