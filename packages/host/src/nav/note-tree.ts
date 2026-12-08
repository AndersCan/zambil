import type { NoteSummary } from "../server/host-types.ts";

/** A note with its repo-relative path, such as `ops/deploy.md`. */
export interface PlacedNote extends NoteSummary {
  path: string;
}

/**
 * One folder of the repo. `name` is its last path segment and `path` its repo-relative path, both `""`
 * for the root; `folders` and `notes` are its direct children.
 */
export interface NoteFolder {
  name: string;
  path: string;
  folders: NoteFolder[];
  notes: PlacedNote[];
}

/**
 * The folder tree of the notes, rooted at `{ name: "", path: "" }`. Folders exist only where a note is in
 * them or below; a `SKILL.md` note sits in its folder's parent. Notes are the given objects, sorted in place
 * within each folder.
 */
export function buildNoteTree(notes: readonly PlacedNote[]): NoteFolder {
  const root: NoteFolder = { name: "", path: "", folders: [], notes: [] };
  const foldersByPath = new Map<string, NoteFolder>([["", root]]);
  for (const note of notes) {
    folderFor(foldersByPath, { folderPath: folderPathOf(note.path) }).notes.push(note);
  }
  sortWithin(root);
  return root;
}

/** The repo-relative path of the folder to find, `""` for the root. */
export interface FindFolderOptions {
  path: string;
}

/** The folder of `tree` whose `path` is exactly `options.path` (case kept), or `undefined`. */
export function findFolder(tree: NoteFolder, options: FindFolderOptions): NoteFolder | undefined {
  if (tree.path === options.path) {
    return tree;
  }
  for (const child of tree.folders) {
    const found = findFolder(child, options);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

/** The number of notes in `folder` and in every folder below it. */
export function countNotes(folder: NoteFolder): number {
  let total = folder.notes.length;
  for (const child of folder.folders) {
    total += countNotes(child);
  }
  return total;
}

const SKILL_FILE_NAME = "SKILL.md";

function folderPathOf(notePath: string): string {
  const segments = notePath.split("/");
  const fileName = segments.pop();
  if (fileName === SKILL_FILE_NAME) {
    segments.pop();
  }
  return segments.join("/");
}

interface FolderForOptions {
  folderPath: string;
}

function folderFor(foldersByPath: Map<string, NoteFolder>, options: FolderForOptions): NoteFolder {
  const { folderPath } = options;
  const existing = foldersByPath.get(folderPath);
  if (existing !== undefined) {
    return existing;
  }
  const segments = folderPath.split("/");
  const name = segments.pop() ?? "";
  const parent = folderFor(foldersByPath, { folderPath: segments.join("/") });
  const folder: NoteFolder = {
    name,
    path: folderPath,
    folders: [],
    notes: [],
  };
  parent.folders.push(folder);
  foldersByPath.set(folderPath, folder);
  return folder;
}

function sortWithin(folder: NoteFolder): void {
  folder.folders.sort((left, right) => compareByName({ left, right }));
  folder.notes.sort((left, right) => compareByName({ left, right }));
  for (const child of folder.folders) {
    sortWithin(child);
  }
}

export interface SortableEntry {
  name: string;
  path: string;
}

export interface CompareByNameOptions {
  left: SortableEntry;
  right: SortableEntry;
}

/**
 * Orders two folders or notes for display: by name ignoring case and accents,
 * then by name as written, then by path. Negative puts `left` first, positive
 * puts `right` first; 0 only when name and path are both equal.
 */
export function compareByName(options: CompareByNameOptions): number {
  const { left, right } = options;
  const byLocale = left.name.localeCompare(right.name, "en", { sensitivity: "base" });
  if (byLocale !== 0) {
    return byLocale;
  }
  if (left.name < right.name) {
    return -1;
  }
  if (left.name > right.name) {
    return 1;
  }
  if (left.path < right.path) {
    return -1;
  }
  if (left.path > right.path) {
    return 1;
  }
  return 0;
}
