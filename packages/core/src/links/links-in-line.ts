import type { Note } from "../note/note.ts";
import type { RenderContext } from "../render/describe-link.ts";
import type { Wikilink } from "../render/find-wikilinks.ts";
import type { WikilinkTarget } from "../render/parse-wikilink-target.ts";
import { findMarkdownLinks } from "../render/find-markdown-links.ts";
import { findWikilinks } from "../render/find-wikilinks.ts";

/** The note that holds the links, and the repo that Markdown link paths are read in. */
export interface LinksInLineOptions {
  notePath: string;
  repo: RenderContext["repo"];
}

/** The `[[links]]` and the Markdown links to notes in a line. A Markdown link inside a `[[link]]` is not one. */
export function linksInLine(source: string, options: LinksInLineOptions): Wikilink[] {
  const wikilinks = findWikilinks(source);
  const markdown = findMarkdownLinks(source, options).filter(
    (link) => !wikilinks.some((wiki) => link.start < wiki.end && wiki.start < link.end),
  );
  return [...wikilinks, ...markdown].sort((first, second) => first.start - second.start);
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
