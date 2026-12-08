import type { Note } from "@zambil/core/note";
import type { ReadNoteFile } from "../server/host-types.ts";
import { scanVisibleLines } from "@zambil/core/scan-visible-lines";
import { splitFrontmatter } from "@zambil/core/split-frontmatter";

/** The text a reader sees in a note file, without frontmatter, comments or fence lines. */
export function visibleBody(content: string): string {
  const { content: text } = splitFrontmatter(content);
  const kept: string[] = [];
  for (const line of scanVisibleLines(text)) {
    if (line.kind === "text" || line.fence === "inside") kept.push(line.text);
  }
  return kept.join("\n").replace(/\n+$/, "");
}

/** How to read a note file now. */
export interface ReadSearchBodiesOptions {
  read: ReadNoteFile;
}

/** Each note's search text keyed by `note.path`; a missing file gives `""`. Reads every note once. */
export function readSearchBodies(
  notes: readonly Note[],
  options: ReadSearchBodiesOptions,
): Map<string, string> {
  const bodies = new Map<string, string>();
  for (const note of notes) {
    const file = options.read(note.path);
    bodies.set(note.path, file === undefined ? "" : visibleBody(file));
  }
  return bodies;
}
