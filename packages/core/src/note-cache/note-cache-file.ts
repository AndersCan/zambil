import type { CachedNote, NoteCache } from "./parse-note-cache.ts";
import { formatNoteCache, parseNoteCache } from "./parse-note-cache.ts";
import { createHash } from "node:crypto";
import type { Either } from "../either.ts";
import { join } from "node:path";
import type { NoteFilesIo } from "../repo/repo-file-access.ts";
import { right } from "../either.ts";

/** The zambil cache folder. */
export interface CacheFolderOptions {
  cacheFolder: string;
}

/** The zambil cache folder, and the file actions that read and write the cache. */
export interface NoteCacheFileOptions extends CacheFolderOptions {
  io: NoteFilesIo;
}

/** The zambil cache folder, the file actions, and the parser key that the cached notes must have. */
export interface ReadNoteCacheOptions extends NoteCacheFileOptions {
  parserKey: string;
}

/** The cache file of a repo. Its name is a hash of the repo root, so each repo has its own file. */
export function noteCachePath(root: string, options: CacheFolderOptions): string {
  const name = createHash("sha256").update(root).digest("hex").slice(0, 16);
  return join(options.cacheFolder, "notes", `${name}.json`);
}

/**
 * The cached notes of a repo, by path. A missing or broken file, or one that other code or another
 * repo wrote, gives no notes: the cache only saves time, so the notes are then parsed again.
 */
export function readNoteCache(
  root: string,
  options: ReadNoteCacheOptions,
): Map<string, CachedNote> {
  const text = options.io.readText(noteCachePath(root, options));
  const cache = text.ok ? parseNoteCache(text.value) : undefined;
  const isUsable = cache?.parserKey === options.parserKey && cache.root === root;
  return isUsable ? cache.entries : new Map();
}

/**
 * Writes the cache of a repo. The write goes through a temporary file, so that a reader never sees
 * half a file. It writes synchronously, like the note reads, because a hook runs it.
 */
export function writeNoteCache(
  cache: NoteCache,
  options: NoteCacheFileOptions,
): Either<unknown, string> {
  const path = noteCachePath(cache.root, options);
  const written = options.io.writeText(path, formatNoteCache(cache));
  return written.ok ? right(path) : written;
}
