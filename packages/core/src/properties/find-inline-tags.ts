import { scanVisibleLines } from "./scan-visible-lines.ts";

const inlineCodePattern = /`[^`\n]*`/g;
const tagPattern = /(?<=^|\s)#(?<tag>[\p{L}\p{N}_/-]+)/gu;
const digitsOnly = /^\d+$/;

/**
 * Finds the `#tags` in a note's Markdown, as Obsidian does: a tag follows a space or a line start, holds
 * letters, digits, `_`, `-` and `/`, and is not only digits. Tags in code and in Obsidian comments
 * (`%%` ... `%%`) are skipped.
 */
export function findInlineTags(content: string): string[] {
  const shown = scanVisibleLines(content).flatMap((line) =>
    line.kind === "text" ? [line.text] : [],
  );
  const prose = shown.join("\n").replaceAll(inlineCodePattern, " ");
  const tags: string[] = [];
  for (const match of prose.matchAll(tagPattern)) {
    const tag = match.groups?.tag;
    if (tag !== undefined && !digitsOnly.test(tag)) tags.push(tag);
  }
  return tags;
}
