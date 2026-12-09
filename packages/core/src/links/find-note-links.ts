import { findWikilinks } from "../render/find-wikilinks.ts";
import { scanVisibleLines } from "../properties/scan-visible-lines.ts";
import { splitFrontmatter } from "../properties/split-frontmatter.ts";
import type { Wikilink } from "../render/find-wikilinks.ts";

interface LineAt {
  text: string;
  start: number;
}

interface LinesAtOptions {
  offset: number;
}

function linesAt(block: string, options: LinesAtOptions): LineAt[] {
  const lines: LineAt[] = [];
  let start = options.offset;
  for (const text of block.split("\n")) {
    lines.push({ text, start });
    start += text.length + 1;
  }
  return lines;
}

function linksIn(line: LineAt): Wikilink[] {
  const links: Wikilink[] = [];
  for (const link of findWikilinks(line.text)) {
    links.push({ ...link, start: line.start + link.start, end: line.start + link.end });
  }
  return links;
}

/**
 * Finds every link and embed in a whole note file, frontmatter included, with offsets counted from the
 * start of `text`, so `text.slice(start, end)` is each link's raw text. Links in fenced code blocks and
 * inline code spans are skipped; links in `%%` comments and indented code are kept.
 */
export function findNoteLinks(text: string): Wikilink[] {
  const { content } = splitFrontmatter(text);
  const contentStart = text.length - content.length;
  const links: Wikilink[] = [];
  for (const line of linesAt(text.slice(0, contentStart), { offset: 0 })) {
    links.push(...linksIn(line));
  }
  const visible = scanVisibleLines(content);
  for (const [index, line] of linesAt(content, { offset: contentStart }).entries()) {
    if (visible[index]?.kind === "code") continue;
    links.push(...linksIn(line));
  }
  return links;
}
