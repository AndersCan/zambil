import type { Either } from "../either.ts";

/** One entry of a folder: its name, and whether it is a file or a folder. A `Dirent` fits it. */
export interface FolderEntry {
  name: string;
  isFile(): boolean;
  isDirectory(): boolean;
}

/** The times and size of a file, as the note cache compares them. */
export interface FileTimes {
  size: number;
  mtimeMs: number;
  ctimeMs: number;
}

/** `create` fails when a file is already at the path. `replace` overwrites the note that is there. */
export type WriteMode = "create" | "replace";

/** The text of the note and how to treat a file that is already there. */
export interface WriteNoteFileOptions {
  text: string;
  mode: WriteMode;
}

/** What is at an absolute path, without following a link: nothing, a folder, a symbolic link, or another kind of entry. */
export type FolderState = "missing" | "folder" | "link" | "other";

/** The file actions that the note cache and the note parser use. Each returns its error as a value. */
export interface NoteFilesIo {
  readText(path: string): Either<unknown, string>;
  /** The names of the entries in a folder. */
  listFolder(path: string): Either<unknown, string[]>;
  stat(path: string): Either<unknown, FileTimes>;
  /** Creates the parent folder, then writes through a temporary file in that folder, so a reader never sees half a file. */
  writeText(path: string, text: string): Either<unknown, undefined>;
}

/** Where a repo's folders and files come from: the folders it lists, and the file actions it reads and writes. */
export interface RepoFiles {
  readFolder: (path: string) => Either<unknown, FolderEntry[]>;
  io: NoteFilesIo;
  /** True when a regular file is at the absolute path. */
  isFile: (path: string) => boolean;
  /** True when the bytes at the absolute path are valid UTF-8. Left out where every text is. */
  isUtf8File?: (path: string) => boolean;
  /** What is at the absolute path, without following a link. */
  folderState: (path: string) => FolderState;
  /** Writes a note at the absolute path. `create` makes missing folders and fails when a file is there. `replace` overwrites. */
  writeNote: (path: string, options: WriteNoteFileOptions) => Either<unknown, true>;
  /** Deletes the file at the absolute path. A file that is not there fails with its error. */
  removeFile: (path: string) => Either<unknown, true>;
}
