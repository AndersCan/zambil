import { codeSpans, isInSpan } from "../properties/code-spans.ts";
import { parseWikilinkTarget } from "./parse-wikilink-target.ts";
import type { WikilinkTarget } from "./parse-wikilink-target.ts";

/** `[[name]]` links to a note, and `![[name]]` embeds it. */
export type WikilinkKind = "link" | "embed";

/** One link in a line of text, with its place in the line. */
export interface Wikilink {
  kind: WikilinkKind;
  raw: string;
  start: number;
  end: number;
  target: WikilinkTarget;
}

const wikilinkPattern = /(?<bang>!?)\[\[(?<inner>[^[\]\n]+?)\]\]/g;

/** Finds the links and embeds in one line of text. A link inside an inline code span is plain text. */
export function findWikilinks(text: string): Wikilink[] {
  const spans = codeSpans(text);
  const links: Wikilink[] = [];
  for (const match of text.matchAll(wikilinkPattern)) {
    const start = match.index;
    if (isInSpan(spans, start)) continue;
    const kind = match.groups?.bang === "!" ? "embed" : "link";
    const target = parseWikilinkTarget(match.groups?.inner ?? "");
    links.push({ kind, raw: match[0], start, end: start + match[0].length, target });
  }
  return links;
}
