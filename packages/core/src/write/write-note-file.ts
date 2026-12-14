import { left, right } from "../either.ts";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Either } from "../either.ts";
import type { WriteNoteFileOptions } from "../repo/repo-file-access.ts";

/** The disk actions that a note write needs. */
export interface WriteNoteIo {
  makeFolder: (path: string) => void;
  writeFile: (path: string, options: WriteNoteFileOptions) => void;
}

/** The text of the note, how to treat a file that is already there, and the disk actions that write it. */
export interface WriteNoteOptions extends WriteNoteFileOptions {
  io?: WriteNoteIo;
}

const unsafeWriteNoteIo: WriteNoteIo = {
  makeFolder: (path) => mkdirSync(dirname(path), { recursive: true }),
  writeFile: (path, options) =>
    writeFileSync(path, options.text, { flag: options.mode === "create" ? "wx" : "w" }),
};

/** Writes a note file. A new note also gets its missing folders. */
export function writeNoteFile(path: string, options: WriteNoteOptions): Either<unknown, true> {
  const io = options.io ?? unsafeWriteNoteIo;
  try {
    if (options.mode === "create") io.makeFolder(path);
    io.writeFile(path, options);
    return right(true);
  } catch (error: unknown) {
    return left(error);
  }
}
