import type { Note } from "../note/note.ts";
import type { RenderContext } from "../render/describe-link.ts";
import type { Wikilink } from "../render/find-wikilinks.ts";
import type { WikilinkTarget } from "../render/parse-wikilink-target.ts";
import { findMarkdownLinks } from "../render/find-markdown-links.ts";
import { findWikilinks } from "../render/find-wikilinks.ts";
import type { CodeSpan } from "../properties/code-spans.ts";
import { isInSpan } from "../properties/code-spans.ts";

/** The note that holds the links, the repo that Markdown link paths are read in, and the comments of the line, whose links are text. */
export interface LinksInLineOptions {
  notePath: string;
  comments?: CodeSpan[] | undefined;
  repo: RenderContext["repo"];
}

/** The `[[links]]` and the Markdown links to notes in a line. A Markdown link inside a `[[link]]` is not one. */
export function linksInLine(source: string, options: LinksInLineOptions): Wikilink[] {
  const wikilinks = findWikilinks(source);
  const markdown = findMarkdownLinks(source, options).filter(
    (link) => !wikilinks.some((wiki) => link.start < wiki.end && wiki.start < link.end),
  );
  const comments = options.comments ?? [];
  const links = [...wikilinks, ...markdown].filter((link) => !isInSpan(comments, link.start));
  return links.sort((first, second) => first.start - second.start);
}

/** The note that holds a link. */
export interface InNoteOptions {
  note: Note;
}

/** A target with an empty name, such as `#Steps`, points to the note that holds it. */
export function inNote(target: WikilinkTarget, options: InNoteOptions): WikilinkTarget {
  if (target.name !== "") return target;
  const { name } = options.note;
  return { ...target, name, text: `${name}${target.text}` };
}
