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

interface ClosesFenceOptions {
  fence: string;
}

function closesFence(text: string, options: ClosesFenceOptions): boolean {
  const match = fencePattern.exec(text)?.groups?.fence;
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

/** Tells whether a `%%` comment is opened and never closed, so that it hides the rest of the note. */
export function hasUnclosedComment(content: string): boolean {
  return scan(content).inComment;
}

// A list item marker of at most three spaces, and the spaces after it (its gap).
const listItemPattern = /^( {0,3})(?:[-*+]|\d{1,9}[.)])(?= |$)( *)/;
const headingPattern = /^ {0,3}#{1,6}(?:[ \t]|$)/;
// A setext underline (`===` or `---` under a paragraph) and a thematic break both end the block before them.
const blockEndPattern = /^ {0,3}(?:=+|-+|(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})[ \t]*$/;

/** The width of the spaces at the start of a line, where a tab counts as four. */
function indentWidth(text: string): number {
  let width = 0;
  for (const char of /^[ \t]*/.exec(text)?.[0] ?? "") width += char === "\t" ? 4 : 1;
  return width;
}

/** The column where the content of a list item starts, or undefined when the line is not a list item. */
function listContentColumn(text: string): number | undefined {
  const match = listItemPattern.exec(text);
  if (match === null) return undefined;
  const gap = (match[2] ?? "").length;
  const markerEnd = match[0].length - gap;
  // CommonMark: a gap of five or more spaces means the content starts one column after the marker.
  return markerEnd + (gap > 4 ? 1 : Math.max(gap, 1));
}

function scan(content: string): { lines: VisibleLine[]; inComment: boolean } {
  const lines: VisibleLine[] = [];
  let openFence: string | undefined = undefined;
  const state: CommentState = { inComment: false };
  let mayBeIndentedCode: boolean = true;
  // The content column of the innermost list item the line is in, if any.
  let listColumn: number | undefined = undefined;
  for (const text of content.split(/\r?\n/)) {
    if (openFence !== undefined) {
      const isClosing = closesFence(text, { fence: openFence });
      lines.push({ kind: "code", text, fence: isClosing ? "close" : "inside" });
      if (isClosing) {
        openFence = undefined;
        // The block after a closing fence starts fresh, so an indented line there is code.
        mayBeIndentedCode = true;
      }
      continue;
    }
    const fence = state.inComment ? undefined : fencePattern.exec(text)?.groups?.fence;
    if (fence !== undefined) {
      openFence = fence;
      lines.push({ kind: "code", text, fence: "open" });
      continue;
    }
    const isBlank = text.trim() === "";
    const width = indentWidth(text);
    // A line less indented than the list item it is in ends that item, unless it starts a new one.
    if (!isBlank && width < (listColumn ?? 0)) listColumn = undefined;
    if (!isBlank && !blockEndPattern.test(text)) {
      listColumn = listContentColumn(text) ?? listColumn;
    }
    // Inside a list item, indentation counts from its content column: four more spaces make code.
    const relativeWidth = width - (listColumn ?? 0);
    const isIndentedCode: boolean = !state.inComment && mayBeIndentedCode && relativeWidth >= 4;
    // A heading ends on its own line, so an indented line after it is code, as in CommonMark.
    mayBeIndentedCode =
      isBlank || isIndentedCode || headingPattern.test(text) || blockEndPattern.test(text);
    if (isIndentedCode) {
      // An indented code block, also under a list item: a `%%` there is code and opens no comment.
      lines.push({ kind: "text", text });
      continue;
    }
    const hidden = hideComments(text, state);
    state.inComment = hidden.inComment;
    lines.push({ kind: "text", text: hidden.visible });
  }
  return { lines, inComment: state.inComment };
}
