import { appendFile, mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { formatUsageLines, parseUsageLines } from "@zambil/core/usage-entry";
import { left, right, wrap } from "@zambil/core/either";
import type { Either } from "@zambil/core/either";
import type { UsageEntry } from "@zambil/core/usage-entry";
import type { UserEnvironment } from "@zambil/core/locate-repo";

/** A log past this size keeps only its newest half, so that it never grows without end. */
export const usageLogMaxBytes = 1_048_576;

/**
 * The usage log: `$XDG_CACHE_HOME/zambil/usage.jsonl`, or `~/.cache/zambil/usage.jsonl`. A new log is
 * readable by its owner only, because it names the notes and the repo.
 */
export function usageLogPath(environment: UserEnvironment): string {
  const cacheHome = environment.cacheHome ?? join(environment.home, ".cache");
  return join(cacheHome, "zambil", "usage.jsonl");
}

/** The text to write. */
export interface FileTextOptions {
  text: string;
}

/** The new path of the file. */
export interface RenameOptions {
  to: string;
}

/** How the log reaches the disk. A test passes a fake. */
export interface UsageLogFiles {
  makeFolder: (path: string) => Promise<unknown>;
  append: (path: string, options: FileTextOptions) => Promise<void>;
  read: (path: string) => Promise<string>;
  /** The size of a file in bytes. */
  size: (path: string) => Promise<number>;
  write: (path: string, options: FileTextOptions) => Promise<void>;
  /** Moves a file over another, in one step. */
  rename: (path: string, options: RenameOptions) => Promise<void>;
}

function unsafeMakeFolder(path: string): Promise<unknown> {
  return mkdir(path, { recursive: true, mode: 0o700 });
}

function unsafeAppendText(path: string, options: FileTextOptions): Promise<void> {
  return appendFile(path, options.text, { mode: 0o600 });
}

function unsafeReadText(path: string): Promise<string> {
  return readFile(path, "utf8");
}

async function unsafeFileSize(path: string): Promise<number> {
  return (await stat(path)).size;
}

function unsafeWriteText(path: string, options: FileTextOptions): Promise<void> {
  return writeFile(path, options.text, { mode: 0o600 });
}

function unsafeRenameFile(path: string, options: RenameOptions): Promise<void> {
  return rename(path, options.to);
}

/** The real files. */
export const unsafeDiskFiles: UsageLogFiles = {
  makeFolder: unsafeMakeFolder,
  append: unsafeAppendText,
  read: unsafeReadText,
  size: unsafeFileSize,
  write: unsafeWriteText,
  rename: unsafeRenameFile,
};

/** How the log reaches the disk; the real disk when not given. */
export interface UsageLogOptions {
  files?: UsageLogFiles;
}

/** The entries to add, and how the log reaches the disk. */
export interface AppendUsageOptions extends UsageLogOptions {
  entries: readonly UsageEntry[];
}

function describe(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

/** The newest whole lines of `text` that fit in half of `usageLogMaxBytes`, oldest first. */
function newestHalf(text: string): string {
  const lines = text.split("\n").filter((line) => line !== "");
  const kept: string[] = [];
  let size = 0;
  for (const line of lines.toReversed()) {
    size += Buffer.byteLength(line) + 1;
    if (size > usageLogMaxBytes / 2) break;
    kept.unshift(`${line}\n`);
  }
  return kept.join("");
}

/**
 * Replaces a log past `usageLogMaxBytes` with its newest half, written beside it and renamed over it, so
 * that a reader never sees it half written. A hook that appends meanwhile can lose its line: that is
 * rare and costs one count.
 */
async function trimLog(path: string, files: UsageLogFiles): Promise<Either<string, undefined>> {
  const size = await wrap(files.size(path));
  if (!size.ok || size.value <= usageLogMaxBytes) return right(undefined);
  const text = await wrap(files.read(path));
  if (!text.ok) return left(describe(text.error));
  const next = `${path}.next`;
  const written = await wrap(files.write(next, { text: newestHalf(text.value) }));
  if (!written.ok) return left(describe(written.error));
  const renamed = await wrap(files.rename(next, { to: path }));
  return renamed.ok ? right(undefined) : left(describe(renamed.error));
}

/**
 * Adds the entries to the end of the log in one append, so that hooks that run at the same time do not
 * mix their lines, then trims a log past `usageLogMaxBytes`. No entries writes nothing.
 */
export async function appendUsage(
  path: string,
  options: AppendUsageOptions,
): Promise<Either<string, undefined>> {
  const { entries } = options;
  if (entries.length === 0) return right(undefined);
  const files = options.files ?? unsafeDiskFiles;
  const created = await wrap(files.makeFolder(dirname(path)));
  if (!created.ok) return left(describe(created.error));
  const appended = await wrap(files.append(path, { text: formatUsageLines(entries) }));
  if (!appended.ok) return left(describe(appended.error));
  return trimLog(path, files);
}

/** The entries of the log. A missing or unreadable log has none. */
export async function readUsage(
  path: string,
  options: UsageLogOptions = {},
): Promise<UsageEntry[]> {
  const files = options.files ?? unsafeDiskFiles;
  const text = await wrap(files.read(path));
  return text.ok ? parseUsageLines(text.value) : [];
}
