import { codeSpans } from "./code-spans.ts";
import { scanVisibleLines } from "./scan-visible-lines.ts";

const tagPattern = /(?<=^|\s)#(?<tag>[\p{L}\p{N}_/-]+)/gu;
const digitsOnly = /^\d+$/;

/** One line with a space in place of each inline code span. */
function withoutCode(text: string): string {
  let prose = "";
  let cursor = 0;
  for (const span of codeSpans(text)) {
    const before = text.slice(cursor, span.start);
    prose += `${before} `;
    cursor = span.end;
  }
  return prose + text.slice(cursor);
}

/**
 * Finds the `#tags` in a note's Markdown, as Obsidian does: a tag follows a space or a line start, holds
 * letters, digits, `_`, `-` and `/`, and is not only digits. Tags in code and in Obsidian comments
 * (`%%` ... `%%`) are skipped.
 */
export function findInlineTags(content: string): string[] {
  const shown = scanVisibleLines(content).flatMap((line) =>
    line.kind === "text" ? [withoutCode(line.text)] : [],
  );
  const prose = shown.join("\n");
  const tags: string[] = [];
  for (const match of prose.matchAll(tagPattern)) {
    const tag = match.groups?.tag;
    if (tag !== undefined && !digitsOnly.test(tag)) tags.push(tag);
  }
  return tags;
}
