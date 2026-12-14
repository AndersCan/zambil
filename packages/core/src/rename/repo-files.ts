import type { FileText, RenameFiles } from "./apply-rename.ts";
import { left, right } from "../either.ts";
import type { Either } from "../either.ts";
import { join } from "node:path";
import type { RepoFiles } from "../repo/repo-file-access.ts";
import { unsafeDiskRepoFiles } from "../repo/load-repo.ts";

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface WriteOptions {
  root: string;
  mode: "create" | "replace";
  files: RepoFiles;
}

function writeFile(file: FileText, options: WriteOptions): Either<string, void> {
  const written = options.files.writeNote(join(options.root, file.path), {
    text: file.text,
    mode: options.mode,
  });
  return written.ok ? right(undefined) : left(describeError(written.error));
}

interface RemoveOptions {
  root: string;
  files: RepoFiles;
}

function removeFile(path: string, options: RemoveOptions): Either<string, void> {
  const removed = options.files.removeFile(join(options.root, path));
  return removed.ok ? right(undefined) : left(describeError(removed.error));
}

/**
 * The rename's writes on the files of the repo at `root`; each failure gives the error's message.
 * `files` is where the files are written and removed: the real disk by default, or a loaded repo's files.
 */
export function repoFiles(root: string, files: RepoFiles = unsafeDiskRepoFiles): RenameFiles {
  return {
    create: (file) => writeFile(file, { root, mode: "create", files }),
    replace: (file) => writeFile(file, { root, mode: "replace", files }),
    remove: (path) => removeFile(path, { root, files }),
  };
}
