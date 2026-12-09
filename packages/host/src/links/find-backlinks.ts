import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { findNote } from "@zambil/core/find-note";
import { findNoteLinks } from "@zambil/core/find-note-links";
import type { Note } from "@zambil/core/note";
import type { ReadNoteFile } from "../server/host-types.ts";

/** The loaded repo, and how to read a note file now. */
export interface FindBacklinksOptions {
  repo: Pick<ConfigurationRepo, "notes" | "names">;
  read: ReadNoteFile;
}

type FoundLink = ReturnType<typeof findNoteLinks>[number];

interface AnyLinkReachesOptions {
  links: FoundLink[];
  repo: FindBacklinksOptions["repo"];
}

/**
 * The notes that link to or embed `note`, each once, in the order of `repo.notes`. A note whose file `read`
 * gives `undefined` for is skipped, and a name that two notes share links to neither.
 */
export function findBacklinks(note: Note, options: FindBacklinksOptions): Note[] {
  const backlinks: Note[] = [];
  for (const candidate of options.repo.notes) {
    if (candidate.path === note.path) continue;
    const text = options.read(candidate.path);
    if (text === undefined) continue;
    const links = findNoteLinks(text);
    if (anyLinkReaches(note, { links, repo: options.repo })) {
      backlinks.push(candidate);
    }
  }
  return backlinks;
}

function anyLinkReaches(note: Note, options: AnyLinkReachesOptions): boolean {
  for (const link of options.links) {
    const lookup = findNote(options.repo, { name: link.target.name });
    if (lookup.kind === "found" && lookup.note.path === note.path) return true;
  }
  return false;
}
