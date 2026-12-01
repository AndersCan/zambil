import type { FencePart } from "../properties/scan-visible-lines.ts";
import { scanVisibleLines } from "../properties/scan-visible-lines.ts";

/** One line of a note as an agent sees it. Links in a `code` line are plain text, as in Obsidian. */
export type MarkdownLine =
  | { kind: "text"; text: string }
  | { kind: "code"; text: string; fence: FencePart }
  | { kind: "heading"; text: string; level: number; title: string };

const headingPattern = /^ {0,3}(?<marks>#{1,6})[ \t]+(?<title>.*?)(?:[ \t]+#+)?[ \t]*$/;

/**
 * Splits the text of a note into lines and marks the fenced code blocks and the ATX headings. Obsidian
 * comments are removed first, so a heading or a block id in a comment is not in the lines.
 */
export function scanLines(content: string): MarkdownLine[] {
  return scanVisibleLines(content).map((line): MarkdownLine => {
    if (line.kind === "code") return line;
    const heading = headingPattern.exec(line.text)?.groups;
    if (heading === undefined) return { kind: "text", text: line.text };
    const level = (heading.marks ?? "").length;
    return { kind: "heading", text: line.text, level, title: heading.title ?? "" };
  });
}
