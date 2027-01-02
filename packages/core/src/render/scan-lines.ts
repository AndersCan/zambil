import type { FencePart } from "../properties/scan-visible-lines.ts";
import type { CodeSpan } from "../properties/code-spans.ts";
import { htmlCommentSpans } from "./html-comment-spans.ts";
import { scanNote } from "../properties/scan-visible-lines.ts";

/**
 * One line of a note as an agent sees it. Links in a `code` line are plain text, as in Obsidian, and so are links
 * in the `comments` of a line: the parts of it in an HTML comment.
 */
export type MarkdownLine =
  | { kind: "text"; text: string; isIndentedCode?: true; comments?: CodeSpan[] }
  | { kind: "code"; text: string; fence: FencePart }
  | { kind: "heading"; text: string; level: number; title: string; comments?: CodeSpan[] };

const headingPattern = /^ {0,3}(?<marks>#{1,6})(?:[ \t]+(?<title>.*?))?(?:[ \t]+#+)?[ \t]*$/;

/**
 * Splits the text of a note into lines and marks the fenced code blocks and the ATX headings. Obsidian
 * comments are removed first, so a heading or a block id in a comment is not in the lines.
 */
export function scanLines(content: string): MarkdownLine[] {
  const { lines, indentedCode, inItem } = scanNote(content);
  const commentSpans = htmlCommentSpans(lines, { indentedCode });
  return lines.map((line, index): MarkdownLine => {
    if (line.kind === "code") return line;
    // A heading in a list item is read with its indent counted from the item, so a tab can be the indent.
    const heading = headingPattern.exec(inItem.get(index) ?? line.text)?.groups;
    const comments = commentSpans.get(index);
    const inComment = comments === undefined ? {} : { comments };
    if (indentedCode.has(index)) return { ...line, isIndentedCode: true, ...inComment };
    if (heading === undefined) return { kind: "text", text: line.text, ...inComment };
    const level = (heading.marks ?? "").length;
    return { kind: "heading", text: line.text, level, title: heading.title ?? "", ...inComment };
  });
}
