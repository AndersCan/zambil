import { dirname, join } from "node:path";
import { formatSessionFile, parseSessionFile } from "./parse-session-file.ts";
import { left, right, wrap } from "@zambil/core/either";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import type { Either } from "@zambil/core/either";
import type { HookSession } from "@zambil/core/harness";
import type { ShownNotes } from "./shown-notes.ts";
import type { UserEnvironment } from "@zambil/core/locate-repo";
/** A session file older than this is from a session that ended, so a hook removes it. */
export const sessionFileMaxAge = 7 * 24 * 60 * 60 * 1000;

const safeId = /^[\w-]+$/;

/** The folder of the session files: `$XDG_CACHE_HOME/zambil/sessions`, or `~/.cache/zambil/sessions`. */
export function sessionFolder(environment: UserEnvironment): string {
  const cacheHome = environment.cacheHome ?? join(environment.home, ".cache");
  return join(cacheHome, "zambil", "sessions");
}

/** Where zambil keeps the cache folder. */
export interface SessionFileOptions {
  environment: UserEnvironment;
}

/** The text to write. */
export interface WriteFileOptions {
  text: string;
}

/** The new path of a file that is moved. */
export interface RenameOptions {
  newPath: string;
}

/** How the session files reach the disk. A test passes a fake. */
export interface SessionFileDisk {
  readFile: (path: string) => Promise<string>;
  writeFile: (path: string, options: WriteFileOptions) => Promise<void>;
  /** Moves a file over another, in one step. */
  rename: (path: string, options: RenameOptions) => Promise<void>;
  /** Removes a file. A missing file is fine. */
  remove: (path: string) => Promise<void>;
  makeFolder: (path: string) => Promise<unknown>;
  /** The names of the entries of a folder. */
  readFolder: (path: string) => Promise<string[]>;
  /** The modification time of a file, in milliseconds since the epoch. */
  modifiedMs: (path: string) => Promise<number>;
}

export const unsafeDiskSessionFiles: SessionFileDisk = {
  readFile: (path) => readFile(path, "utf8"),
  writeFile: (path: string, options: WriteFileOptions) => writeFile(path, options.text),
  rename: (path: string, options: RenameOptions) => rename(path, options.newPath),
  remove: (path) => rm(path, { force: true }),
  makeFolder: (path) => mkdir(path, { recursive: true }),
  readFolder: (path) => readdir(path),
  modifiedMs: async (path) => (await stat(path)).mtimeMs,
};

/** The disk that the session files use. The real disk when none is given. */
export interface SessionFileDiskOptions {
  disk?: SessionFileDisk;
}

/**
 * The file that lists the notes of one context window: `<session>.json`, or `<session>--<agent>.json`
 * in a subagent. An id with a character that does not belong in a file name gives no file.
 */
export function sessionFilePath(
  session: HookSession,
  options: SessionFileOptions,
): string | undefined {
  const ids =
    session.agentId === undefined ? [session.sessionId] : [session.sessionId, session.agentId];
  if (!ids.every((id) => safeId.test(id))) return undefined;
  const name = ids.join("--");
  return join(sessionFolder(options.environment), `${name}.json`);
}

/** The notes that the context window holds. A missing or broken file means none. */
export async function readShownNotes(
  path: string,
  options: SessionFileDiskOptions = {},
): Promise<ShownNotes> {
  const disk = options.disk ?? unsafeDiskSessionFiles;
  const text = await wrap(disk.readFile(path));
  return text.ok ? parseSessionFile(text.value) : {};
}

function describe(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

/** The notes to write, and the disk that holds them. */
export interface WriteShownNotesOptions extends SessionFileDiskOptions {
  shown: ShownNotes;
}

/** Writes the notes to a temporary file and renames it, so that a hook that runs at the same time never reads half a file. */
export async function writeShownNotes(
  path: string,
  options: WriteShownNotesOptions,
): Promise<Either<string, undefined>> {
  const disk = options.disk ?? unsafeDiskSessionFiles;
  const created = await wrap(disk.makeFolder(dirname(path)));
  if (!created.ok) return left(describe(created.error));
  const temporary = `${path}.${process.pid}.tmp`;
  const text = formatSessionFile(options.shown);
  const written = await wrap(disk.writeFile(temporary, { text }));
  if (!written.ok) return left(describe(written.error));
  const renamed = await wrap(disk.rename(temporary, { newPath: path }));
  if (renamed.ok) return right(undefined);
  await wrap(disk.remove(temporary));
  return left(describe(renamed.error));
}

/** Removes the file of a context window that starts again empty. A missing file is fine. */
export async function removeShownNotes(
  path: string,
  options: SessionFileDiskOptions = {},
): Promise<Either<string, undefined>> {
  const disk = options.disk ?? unsafeDiskSessionFiles;
  const removed = await wrap(disk.remove(path));
  return removed.ok ? right(undefined) : left(describe(removed.error));
}

/** The clock that decides which files are old. */
export interface RemoveOldSessionFilesOptions extends SessionFileDiskOptions {
  now: Date;
}

async function removeIfOld(path: string, options: RemoveOldSessionFilesOptions): Promise<void> {
  const disk = options.disk ?? unsafeDiskSessionFiles;
  const modified = await wrap(disk.modifiedMs(path));
  const age = modified.ok ? options.now.getTime() - modified.value : 0;
  if (age > sessionFileMaxAge) await wrap(disk.remove(path));
}

/** A file that cannot be read or removed stays. */
export async function removeOldSessionFiles(
  folder: string,
  options: RemoveOldSessionFilesOptions,
): Promise<void> {
  const disk = options.disk ?? unsafeDiskSessionFiles;
  const names = await wrap(disk.readFolder(folder));
  if (!names.ok) return;
  const paths = names.value.map((name) => join(folder, name));
  await Promise.all(paths.map((path) => removeIfOld(path, options)));
}
