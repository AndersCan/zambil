import { type Either, left, right } from "@zambil/core/either";
import { findFolder, type NoteFolder } from "../nav/note-tree.ts";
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

const folderPrefix = "/folder/";

/** The address of a folder's page: `/` for the root, else `/folder/` and the path encoded as one component. */
export function folderPath(path: string): string {
  if (path === "") return "/";
  return `${folderPrefix}${encodeURIComponent(path)}`;
}

/** The folder tree to look folders up in. */
export interface RouteFolderOptions {
  tree: NoteFolder;
}

/**
 * Gives the folder a request path names: `/` is the root, `/folder/<encoded path>` is the folder at the
 * decoded path, and anything else (including an empty `/folder/`) is `undefined`. The text after
 * `/folder/` is decoded whole, so `a/b` and `a%2Fb` name the same folder.
 */
export function routeFolder(
  requestPath: string,
  options: RouteFolderOptions,
): Either<string, NoteFolder | undefined> {
  if (requestPath === "/") return right(findFolder(options.tree, { path: "" }));
  if (!requestPath.startsWith(folderPrefix)) return right(undefined);
  const encodedPath = requestPath.slice(folderPrefix.length);
  if (encodedPath === "") return right(undefined);
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(encodedPath);
  } catch {
    return left(`cannot decode ${requestPath}`);
  }
  return right(findFolder(options.tree, { path: decodedPath }));
}

/** The address of the new-note form of a folder: `/new/` and the folder's path through `encodeURIComponent` (`/new/` for the root). Its form posts there too. */
export function newNotePath(folder: string): string {
  return `/new/${encodeURIComponent(folder)}`;
}

/** The address of a note's rename form: `/rename/` and its repo-relative path through `encodeURIComponent`. Its form posts there too. */
export function renamePath(note: Note): string {
  return `/rename/${encodeURIComponent(note.path)}`;
}
