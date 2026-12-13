import { findMarkdownLinks, indexOfFragment } from "../render/find-markdown-links.ts";
import { findNoteLinks } from "./find-note-links.ts";
import type { MarkdownLinkOptions } from "../render/find-markdown-links.ts";
import { nameKey } from "../repo/index-names.ts";
import { scanVisibleLines } from "../properties/scan-visible-lines.ts";
import { splitFrontmatter } from "../properties/split-frontmatter.ts";
import type { Wikilink } from "../render/find-wikilinks.ts";

/** The note's name now, the name it gets, and the note and repo that hold Markdown links to it, if any. */
export interface RewriteLinksOptions {
  from: string;
  to: string;
  markdown?: MarkdownLinkOptions;
}

interface Span {
  start: number;
  end: number;
}

interface RenamedRawOptions {
  newName: string;
}

function innerSpan(link: Wikilink): Span {
  return { start: link.raw.indexOf("[[") + 2, end: link.raw.length - 2 };
}

function nameEnd(inner: string): number {
  let cut = inner.length;
  for (const mark of ["#", "|"]) {
    const index = inner.indexOf(mark);
    if (index !== -1) cut = Math.min(cut, index);
  }
  const isEscapedPipe = inner[cut] === "|" && inner[cut - 1] === "\\";
  return isEscapedPipe ? cut - 1 : cut;
}

function nameSpan(inner: string): Span {
  const before = inner.slice(0, nameEnd(inner));
  const segmentStart = before.lastIndexOf("/") + 1;
  const segment = before.slice(segmentStart);
  const name = segment.trimEnd().replace(/\.md$/i, "").trim();
  const start = segmentStart + (segment.length - segment.trimStart().length);
  return { start, end: start + name.length };
}

function renamedRaw(link: Wikilink, options: RenamedRawOptions): string {
  const inner = innerSpan(link);
  const text = link.raw.slice(inner.start, inner.end);
  const name = nameSpan(text);
  const renamed = text.slice(0, name.start) + options.newName + text.slice(name.end);
  return link.raw.slice(0, inner.start) + renamed + link.raw.slice(inner.end);
}

/** The Markdown link's destination, with the `<` and `>` of an angle-bracket one, and the file name in it. */
function renamedMarkdownRaw(link: Wikilink, options: RenamedRawOptions): string {
  const destStart = link.raw.indexOf("](") + 2;
  const tail = /(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'))?[ \t]*\)$/.exec(link.raw);
  const destEnd = tail?.index ?? link.raw.length;
  const padded = link.raw.slice(destStart, destEnd);
  const lead = /^[ \t]*/.exec(padded)?.[0] ?? "";
  const dest = padded.slice(lead.length);
  const isAngle = dest.startsWith("<");
  const inner = isAngle ? dest.slice(1, -1) : dest;
  const hash = indexOfFragment(inner);
  const pathPart = hash === -1 ? inner : inner.slice(0, hash);
  const fragment = hash === -1 ? "" : inner.slice(hash);
  const slash = pathPart.lastIndexOf("/") + 1;
  const file = pathPart.slice(slash);
  const extension = file.slice(-".md".length);
  const newFile = isAngle
    ? options.newName.replace(/[%#<>]/g, (char) => encodeURIComponent(char)) + extension
    : encodeBareName(options.newName) + extension;
  const newInner = pathPart.slice(0, slash) + newFile + fragment;
  const newDest = isAngle ? `<${newInner}>` : newInner;
  return link.raw.slice(0, destStart) + lead + newDest + link.raw.slice(destEnd);
}

/** A file name written in a bare destination: percent-encoded, with the parentheses that would end the link too. */
function encodeBareName(name: string): string {
  return encodeURIComponent(name).replace(/[()]/g, (char) => {
    const hex = char.charCodeAt(0).toString(16).toUpperCase();
    return `%${hex}`;
  });
}

interface MarkdownLineOptions {
  offset: number;
  markdown: MarkdownLinkOptions;
}

/** The Markdown links in one line, with offsets counted from the start of the note. */
function markdownLinksOnLine(line: string, options: MarkdownLineOptions): Wikilink[] {
  return findMarkdownLinks(line, options.markdown).map((link) => ({
    ...link,
    start: options.offset + link.start,
    end: options.offset + link.end,
  }));
}

/** The Markdown links to notes in a whole note, skipping those in fenced code blocks, as `findNoteLinks` does. */
function markdownLinksIn(text: string, options: MarkdownLinkOptions): Wikilink[] {
  const { content } = splitFrontmatter(text);
  const contentStart = text.length - content.length;
  const links: Wikilink[] = [];
  let offset = 0;
  for (const line of text.slice(0, contentStart).split("\n")) {
    links.push(...markdownLinksOnLine(line, { offset, markdown: options }));
    offset += line.length + 1;
  }
  const visible = scanVisibleLines(content);
  offset = contentStart;
  for (const [index, line] of content.split("\n").entries()) {
    if (visible[index]?.kind !== "code") {
      links.push(...markdownLinksOnLine(line, { offset, markdown: options }));
    }
    offset += line.length + 1;
  }
  return links;
}

interface FoundLink {
  link: Wikilink;
  isMarkdown: boolean;
}

/**
 * Returns `text` with each link to the note `from` renamed to `to`, changing only the name as written.
 * A link matches by `nameKey`; an alias or an empty name never matches. Returns `text` when nothing matches.
 */
export function rewriteLinks(text: string, options: RewriteLinksOptions): string {
  const fromKey = nameKey(options.from);
  const found: FoundLink[] = findNoteLinks(text).map((link) => ({ link, isMarkdown: false }));
  if (options.markdown !== undefined) {
    for (const link of markdownLinksIn(text, options.markdown)) {
      found.push({ link, isMarkdown: true });
    }
  }
  found.sort((first, second) => first.link.start - second.link.start);
  let result = text;
  for (const { link, isMarkdown } of found.reverse()) {
    if (link.target.name === "" || nameKey(link.target.name) !== fromKey) continue;
    const replaced = isMarkdown
      ? renamedMarkdownRaw(link, { newName: options.to })
      : renamedRaw(link, { newName: options.to });
    result = result.slice(0, link.start) + replaced + result.slice(link.end);
  }
  return result;
}
