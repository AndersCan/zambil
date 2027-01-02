import { codeSpans, isInSpan } from "./code-spans.ts";

/** Where a line of a fenced code block is: its opening fence, the code, or its closing fence. */
export type FencePart = "open" | "inside" | "close";

/**
 * One line of a note as Obsidian shows it. A `text` line has its Obsidian comments removed, so it holds
 * only what a reader sees. A `code` line is kept as written, because a comment mark in code is code.
 */
export type VisibleLine =
  | { kind: "text"; text: string }
  | { kind: "code"; text: string; fence: FencePart };

const fencePattern = /^ {0,3}(?<fence>`{3,}|~{3,})/;
const commentMark = "%%";

/** How far the text of the open list item is indented; 0 outside a list item. */
interface FenceMarksOptions {
  itemIndent: number;
}

/** The marks of a fence on this line, whose indent is counted from the text of the open list item that holds it. */
function fenceMarks(text: string, options: FenceMarksOptions): string | undefined {
  const columns = leadingColumns(text);
  const isInItem = columns >= options.itemIndent;
  const line = isInItem
    ? " ".repeat(columns - options.itemIndent) + text.slice(leadingWhitespaceLength(text))
    : text;
  return fencePattern.exec(line)?.groups?.fence;
}

interface ClosesFenceOptions extends FenceMarksOptions {
  fence: string;
}

/** The text of a line with its indent counted from the text of the open list item, or the text as it is outside one. */
function fromItemText(text: string, itemIndent: number): string {
  if (itemIndent === 0 || leadingColumns(text) < itemIndent) return text;
  return " ".repeat(leadingColumns(text) - itemIndent) + text.slice(leadingWhitespaceLength(text));
}

function closesFence(text: string, options: ClosesFenceOptions): boolean {
  const match = fenceMarks(text, options);
  const isSameFence =
    match !== undefined && match[0] === options.fence[0] && match.length >= options.fence.length;
  return isSameFence && text.trim() === match;
}

interface CommentState {
  inComment: boolean;
}

interface HiddenLine {
  visible: string;
  inComment: boolean;
}

/**
 * Removes the Obsidian comments from one line that is not in a code block. A `%%` mark inside an inline
 * code span does not count. A comment can start on one line and end on a later one, so the state of
 * the line before and after is passed in and out.
 */
function hideComments(text: string, state: CommentState): HiddenLine {
  if (!state.inComment && !text.includes(commentMark)) return { visible: text, inComment: false };
  const spans = codeSpans(text);
  let visible = "";
  let inComment = state.inComment;
  let index = 0;
  while (index < text.length) {
    const isMark = text.startsWith(commentMark, index) && !isInSpan(spans, index);
    if (isMark) {
      inComment = !inComment;
      index += commentMark.length;
      continue;
    }
    if (!inComment) visible += text.charAt(index);
    index += 1;
  }
  return { visible, inComment };
}

/**
 * Splits the text of a note into lines as Obsidian shows them: fenced code blocks are kept as written,
 * and the `%%` comments are removed from the other lines. A comment that is not closed hides the rest of
 * the note. Inside a comment, a fence does not open a code block.
 */
export function scanVisibleLines(content: string): VisibleLine[] {
  return scan(content).lines;
}

/** The lines of `scanVisibleLines`, and which of them are in a code block indented by four spaces. */
export interface ScannedNote {
  lines: VisibleLine[];
  /** Indexes in `lines`, which has these lines as `text`. */
  indentedCode: ReadonlySet<number>;
  /**
   * Indexes in `lines` of the text lines in a list item, with the indent counted from the item's text: a
   * tab after `- item` is the same indent as two spaces there. Only the lines whose text changes are here.
   */
  inItem: ReadonlyMap<number, string>;
}

/** Scans a note as `scanVisibleLines` does, and marks the indented code blocks. */
export function scanNote(content: string): ScannedNote {
  return scan(content);
}

/** Tells whether a `%%` comment is opened and never closed, so that it hides the rest of the note. */
export function hasUnclosedComment(content: string): boolean {
  return scan(content).inComment;
}

const indentedPattern = /^(?: {4}|\t)/;
const headingPattern = /^ {0,3}#{1,6}(?:[ \t]|$)/;
// A setext underline (`===` or `---` under a paragraph) and a thematic break both end the block before them.
const blockEndPattern = /^ {0,3}(?:=+|-+|(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})[ \t]*$/;
// A setext underline that is not also a thematic break: under a list item's or a quote's paragraph it is lazy text.
const setextOnlyPattern = /^ {0,3}(?:=+|-{1,2})[ \t]*$/;
const containerStartPattern = /^ {0,3}(?:[-+*]|\d{1,9}[.)]|>)(?:[ \t]|$)/;
const containerMarkerPattern = /^ {0,3}(?:[-+*]|\d{1,9}[.)]|>)[ \t]*/;

function leadingWhitespaceLength(text: string): number {
  return /^[ \t]*/.exec(text)?.[0].length ?? 0;
}

/** The width of the indent in columns, where a tab goes to the next multiple of four. */
function leadingColumns(text: string): number {
  let columns = 0;
  for (const char of text.slice(0, leadingWhitespaceLength(text))) {
    columns = char === "\t" ? columns + 4 - (columns % 4) : columns + 1;
  }
  return columns;
}

function scan(content: string): ScannedNote & { inComment: boolean } {
  const lines: VisibleLine[] = [];
  const indentedCode = new Set<number>();
  const inItem = new Map<number, string>();
  let openFence: string | undefined = undefined;
  const state: CommentState = { inComment: false };
  let mayBeIndentedCode: boolean = true;
  // The open paragraph started on a list item or quote line, so an underline under it continues it.
  let inContainerParagraph: boolean = false;
  // The indent of the text after the container marker, so an underline at that indent is not lazy.
  let containerIndent: number = 0;
  // The content indent of the list item still open, so indented code is measured from it; 0 outside an item.
  let itemIndent: number = 0;
  for (const text of content.split(/\r?\n/)) {
    if (openFence !== undefined) {
      const isClosing = closesFence(text, { fence: openFence, itemIndent });
      lines.push({ kind: "code", text, fence: isClosing ? "close" : "inside" });
      if (isClosing) {
        openFence = undefined;
        // The block after a closing fence starts fresh, so an indented line there is code.
        mayBeIndentedCode = true;
      }
      continue;
    }
    const fence = state.inComment ? undefined : fenceMarks(text, { itemIndent });
    if (fence !== undefined) {
      openFence = fence;
      if (leadingColumns(text) < itemIndent) itemIndent = 0;
      lines.push({ kind: "code", text, fence: "open" });
      continue;
    }
    const isBlank = text.trim() === "";
    const codeIndented: boolean =
      leadingColumns(text) - itemIndent >= 4 || (itemIndent === 0 && indentedPattern.test(text));
    const isIndentedCode: boolean = !state.inComment && mayBeIndentedCode && codeIndented;
    const isLazyUnderline =
      inContainerParagraph &&
      setextOnlyPattern.test(text) &&
      leadingColumns(text) < containerIndent;
    const isBlockEnd = blockEndPattern.test(text) && !isLazyUnderline;
    const endsContainerParagraph = isBlank || isBlockEnd;
    const continuesContainerParagraph = inContainerParagraph && !endsContainerParagraph;
    const startsItem = !endsContainerParagraph && containerStartPattern.test(text);
    if (endsContainerParagraph) inContainerParagraph = false;
    else if (startsItem) {
      inContainerParagraph = true;
      containerIndent = containerMarkerPattern.exec(text)?.[0].length ?? 0;
    } else if (mayBeIndentedCode) inContainerParagraph = false;
    // A line indented less than the item's content, and not a lazy paragraph line, ends the item.
    const indentsPastItem = leadingColumns(text) >= itemIndent;
    const endsItem = !isBlank && !continuesContainerParagraph && !indentsPastItem;
    // A quote outside a list item has no content indent: its blank line ends it, so indented code follows.
    if (startsItem) {
      const isTopQuote =
        text.trimStart().startsWith(">") && leadingColumns(text) < Math.max(itemIndent, 1);
      itemIndent = isTopQuote ? 0 : containerIndent;
    } else if (endsItem) {
      itemIndent = 0;
    }
    // A heading ends on its own line, so an indented line after it is code, as in CommonMark.
    mayBeIndentedCode =
      isBlank ||
      isIndentedCode ||
      headingPattern.test(fromItemText(text, itemIndent)) ||
      isBlockEnd;
    if (isIndentedCode) {
      // An indented code block, also under a list item: a `%%` there is code and opens no comment.
      indentedCode.add(lines.length);
      lines.push({ kind: "text", text });
      continue;
    }
    const hidden = hideComments(text, state);
    state.inComment = hidden.inComment;
    if (itemIndent > 0) inItem.set(lines.length, fromItemText(hidden.visible, itemIndent));
    lines.push({ kind: "text", text: hidden.visible });
  }
  return { lines, indentedCode, inItem, inComment: state.inComment };
}
