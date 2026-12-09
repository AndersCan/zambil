import { findNoteLinks } from "./find-note-links.ts";
import { nameKey } from "../repo/index-names.ts";
import type { Wikilink } from "../render/find-wikilinks.ts";

/** The note's name now, and the name it gets. */
export interface RewriteLinksOptions {
  from: string;
  to: string;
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

/**
 * Returns `text` with each link to the note `from` renamed to `to`, changing only the name as written.
 * A link matches by `nameKey`; an alias or an empty name never matches. Returns `text` when nothing matches.
 */
export function rewriteLinks(text: string, options: RewriteLinksOptions): string {
  const fromKey = nameKey(options.from);
  const links = findNoteLinks(text).reverse();
  let result = text;
  for (const link of links) {
    if (link.target.name === "" || nameKey(link.target.name) !== fromKey) continue;
    const replaced = renamedRaw(link, { newName: options.to });
    result = result.slice(0, link.start) + replaced + result.slice(link.end);
  }
  return result;
}
