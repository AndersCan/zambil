import { type Either, left, right } from "@zambil/core/either";
import type { Note } from "@zambil/core/note";

const notePrefix = "/path/";

/** The address of a note's page: `/path/` and its repo-relative path through `encodeURIComponent`. */
export function notePath(note: Note): string {
  return `${notePrefix}${encodeURIComponent(note.path)}`;
}

/** The repo's notes. */
export interface RouteNoteOptions {
  notes: readonly Note[];
}

/**
 * The note a request path names: `/path/<encoded path>` gives the note whose path is exactly the
 * decoded text, or `undefined` for none. Any other request path gives `undefined`. An escape that
 * does not decode gives an error.
 */
export function routeNote(
  requestPath: string,
  options: RouteNoteOptions,
): Either<string, Note | undefined> {
  if (!requestPath.startsWith(notePrefix)) return right(undefined);
  const encodedPath = requestPath.slice(notePrefix.length);
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(encodedPath);
  } catch {
    return left(`cannot decode ${requestPath}`);
  }
  return right(options.notes.find((note) => note.path === decodedPath));
}
