import { left, right } from "../either.ts";
import { mkdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Either } from "../either.ts";
import { randomUUID } from "node:crypto";
import { readFolder } from "../repo/read-folder.ts";
import { readTextFile } from "../repo/read-text-file.ts";

/** The times and size of a file, as the note cache compares them. */
export interface FileTimes {
  size: number;
  mtimeMs: number;
  ctimeMs: number;
}

/** The file actions that the note cache and the note parser use. Each returns its error as a value. */
export interface NoteFilesIo {
  readText(path: string): Either<unknown, string>;
  /** The names of the entries in a folder. */
  listFolder(path: string): Either<unknown, string[]>;
  stat(path: string): Either<unknown, FileTimes>;
  /** Creates the parent folder, then writes through a temporary file in that folder, so a reader never sees half a file. */
  writeText(path: string, text: string): Either<unknown, undefined>;
}

/** Runs one synchronous file action, and returns its error as a value. */
function attempt<Value>(action: () => Value): Either<unknown, Value> {
  try {
    return right(action());
  } catch (error: unknown) {
    return left(error);
  }
}

const writeText: NoteFilesIo["writeText"] = function (path, text) {
  const partial = `${path}.${randomUUID()}.partial`;
  const folder = attempt(() => mkdirSync(dirname(path), { recursive: true }));
  const written = folder.ok ? attempt(() => writeFileSync(partial, text)) : folder;
  const moved = written.ok ? attempt(() => renameSync(partial, path)) : written;
  if (moved.ok) return right(undefined);
  attempt(() => rmSync(partial, { force: true }));
  return left(moved.error);
};

/** The real file system. It is the only note-cache file that imports `node:fs`. */
export const nodeNoteFilesIo: NoteFilesIo = {
  readText: readTextFile,
  listFolder(path) {
    const entries = readFolder(path);
    if (!entries.ok) return entries;
    return right(entries.value.map((entry) => entry.name));
  },
  stat(path) {
    const stats = attempt(() => statSync(path));
    if (!stats.ok) return stats;
    const { size, mtimeMs, ctimeMs } = stats.value;
    return right({ size, mtimeMs, ctimeMs });
  },
  writeText,
};
