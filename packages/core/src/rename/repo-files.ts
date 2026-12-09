import type { FileText, RenameFiles } from "./apply-rename.ts";
import { left, right } from "../either.ts";
import type { Either } from "../either.ts";
import { join } from "node:path";
import { unlinkSync } from "node:fs";
import { writeNoteFile } from "../write/write-note-file.ts";

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function unsafeRemoveFile(path: string): void {
  unlinkSync(path);
}

function removeFile(path: string): Either<string, void> {
  try {
    unsafeRemoveFile(path);
    return right(undefined);
  } catch (error: unknown) {
    return left(describeError(error));
  }
}

interface WriteOptions {
  root: string;
  mode: "create" | "replace";
}

function writeFile(file: FileText, options: WriteOptions): Either<string, void> {
  const written = writeNoteFile(join(options.root, file.path), {
    text: file.text,
    mode: options.mode,
  });
  return written.ok ? right(undefined) : left(describeError(written.error));
}

/** The rename's writes on the files of the repo at `root`; each failure gives the error's message. */
export function repoFiles(root: string): RenameFiles {
  return {
    create: (file) => writeFile(file, { root, mode: "create" }),
    replace: (file) => writeFile(file, { root, mode: "replace" }),
    remove: (path) => removeFile(join(root, path)),
  };
}
