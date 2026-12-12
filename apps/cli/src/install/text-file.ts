import { chmod, mkdir, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { left, right, wrap } from "@zambil/core/either";
import { dirname } from "node:path";
import type { Either } from "@zambil/core/either";
import { randomUUID } from "node:crypto";

function describe(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

function isMissingFile(reason: unknown): boolean {
  return reason instanceof Error && "code" in reason && reason.code === "ENOENT";
}

/** The text of a file, `undefined` when there is no file, or why it cannot be read. */
export async function readOptionalText(path: string): Promise<Either<string, string | undefined>> {
  const text = await wrap(readFile(path, "utf8"));
  if (text.ok) return right(text.value);
  if (isMissingFile(text.error)) return right(undefined);
  return left(`cannot read ${path}: ${describe(text.error)}`);
}

/** The text to write, and the permissions of the file. */
export interface WriteTextOptions {
  text: string;
  mode: number;
}

/** The permissions to set. */
export interface ChmodOptions {
  mode: number;
}

/** The new path of the file. */
export interface RenameOptions {
  to: string;
}

/** The file-system calls that a write makes. A test passes a fake. */
export interface TextFileSystem {
  realpath: (path: string) => Promise<string>;
  /** The permissions of a file, among what `stat` reports. */
  stat: (path: string) => Promise<{ mode: number }>;
  makeFolder: (path: string) => Promise<unknown>;
  writeFile: (path: string, options: WriteTextOptions) => Promise<void>;
  chmod: (path: string, options: ChmodOptions) => Promise<void>;
  /** Moves a file over another, in one step. */
  rename: (path: string, options: RenameOptions) => Promise<void>;
  remove: (path: string) => Promise<void>;
}

/** The real files. */
export const unsafeDiskTextFiles: TextFileSystem = {
  realpath: (path) => realpath(path),
  stat: (path) => stat(path),
  makeFolder: (path) => mkdir(path, { recursive: true }),
  writeFile: (path: string, options: WriteTextOptions) =>
    writeFile(path, options.text, { mode: options.mode }),
  chmod: (path: string, options: ChmodOptions) => chmod(path, options.mode),
  rename: (path: string, options: RenameOptions) => rename(path, options.to),
  remove: (path) => rm(path, { force: true }),
};

/** The new text of the file; how the file reaches the disk, the real disk when not given. */
export interface ReplaceTextOptions {
  text: string;
  files?: TextFileSystem;
}

interface Target {
  path: string;
  partial: string;
  mode?: number;
}

function partialPath(path: string): string {
  return `${path}.${randomUUID()}.partial`;
}

/** The file that a symbolic link points to, and its permissions, so that a write keeps both. */
async function findTarget(path: string, files: TextFileSystem): Promise<Either<string, Target>> {
  const resolved = await wrap(files.realpath(path));
  if (!resolved.ok) {
    if (isMissingFile(resolved.error)) return right({ path, partial: partialPath(path) });
    return left(`cannot read ${path}: ${describe(resolved.error)}`);
  }
  const status = await wrap(files.stat(resolved.value));
  if (!status.ok) return left(`cannot read ${path}: ${describe(status.error)}`);
  const mode = status.value.mode & 0o777;
  return right({ path: resolved.value, partial: partialPath(resolved.value), mode });
}

/** The new text, and the file system that writes it. */
interface WriteThenRenameOptions {
  text: string;
  files: TextFileSystem;
}

async function writeThenRename(target: Target, options: WriteThenRenameOptions): Promise<void> {
  const { text, files } = options;
  const { partial } = target;
  await files.makeFolder(dirname(target.path));
  await files.writeFile(partial, { text, mode: target.mode ?? 0o666 });
  if (target.mode !== undefined) await files.chmod(partial, { mode: target.mode });
  await files.rename(partial, { to: target.path });
}

/**
 * Writes a file in one step: a reader sees the old text or the new text, never a part of it. A
 * symbolic link stays a link, and the file keeps its permissions.
 */
export async function replaceText(
  path: string,
  options: ReplaceTextOptions,
): Promise<Either<string, string>> {
  const files = options.files ?? unsafeDiskTextFiles;
  const target = await findTarget(path, files);
  if (!target.ok) return target;
  const written = await wrap(writeThenRename(target.value, { text: options.text, files }));
  if (written.ok) return right(path);
  await wrap(files.remove(target.value.partial));
  return left(`cannot write ${path}: ${describe(written.error)}`);
}
