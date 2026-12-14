import { createHash, randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { formatNoteIndex, parseNoteIndex } from "./parse-note-index.ts";
import { left, right, wrap } from "@zambil/core/either";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import type { Either } from "@zambil/core/either";
import type { NoteIndex } from "./parse-note-index.ts";
import { readFileSync } from "node:fs";

/** The disk that the index file uses: whole-file reads and writes, and the folder, rename and remove calls around them. */
export interface NoteIndexDisk {
  readBytes(path: string): Uint8Array | undefined;
  writeBytes(path: string, bytes: Uint8Array): Promise<void>;
  makeFolder(path: string): Promise<void>;
  rename(source: string, target: string): Promise<void>;
  remove(path: string): Promise<void>;
}

/** The real disk. A missing or unreadable file reads as `undefined`. */
export const unsafeNoteIndexDisk: NoteIndexDisk = {
  readBytes: (path) => {
    try {
      return readFileSync(path);
    } catch {
      return undefined;
    }
  },
  writeBytes: (path, bytes) => writeFile(path, bytes),
  makeFolder: (path) => mkdir(path, { recursive: true }).then(() => undefined),
  rename: (source, target) => rename(source, target),
  remove: (path) => rm(path, { force: true }),
};

/** The zambil cache folder, the model whose vectors the caller can use, and the disk to read from. */
export interface ReadNoteIndexOptions {
  cacheFolder: string;
  modelKey: string;
  disk?: NoteIndexDisk | undefined;
}

/** The zambil cache folder, and the disk to write to. */
export interface WriteNoteIndexOptions {
  cacheFolder: string;
  disk?: NoteIndexDisk | undefined;
}

function rootHash(root: string): string {
  return createHash("sha256").update(root).digest("hex").slice(0, 16);
}

/** The index file of a repo. Its name is a hash of the repo root, so each repo has its own file. */
export function noteIndexPath(root: string, options: WriteNoteIndexOptions): string {
  const name = rootHash(root);
  return join(options.cacheFolder, "index", `${name}.index`);
}

/** The JSON index file that zambil wrote before the binary one. A write removes it. */
function oldIndexPath(root: string, options: WriteNoteIndexOptions): string {
  const name = rootHash(root);
  return join(options.cacheFolder, "index", `${name}.json`);
}

/**
 * Reads the index of a repo. A missing or broken file, or one that another model wrote, gives an
 * empty index: the index is a cache, so search still works and only embeds more at query time.
 */
export function readNoteIndex(root: string, options: ReadNoteIndexOptions): NoteIndex {
  const empty = { modelKey: options.modelKey, root, vectors: new Map<string, Float32Array>() };
  const disk = options.disk ?? unsafeNoteIndexDisk;
  const bytes = disk.readBytes(noteIndexPath(root, options));
  if (bytes === undefined) return empty;
  const index = parseNoteIndex(bytes);
  const isUsable = index?.modelKey === options.modelKey && index.root === root;
  return isUsable ? index : empty;
}

/**
 * Writes the index of a repo, through a temporary file, so that a reader never sees half a file. It
 * removes the JSON index of an older zambil.
 */
export async function writeNoteIndex(
  index: NoteIndex,
  options: WriteNoteIndexOptions,
): Promise<Either<string, string>> {
  const disk = options.disk ?? unsafeNoteIndexDisk;
  const path = noteIndexPath(index.root, options);
  const partial = `${path}.${randomUUID()}.partial`;
  const written = await wrap(
    disk.makeFolder(dirname(path)).then(() => disk.writeBytes(partial, formatNoteIndex(index))),
  );
  const moved = written.ok ? await wrap(disk.rename(partial, path)) : written;
  if (!moved.ok) {
    await wrap(disk.remove(partial));
    return left(`cannot write ${path}: ${String(moved.error)}`);
  }
  await wrap(disk.remove(oldIndexPath(index.root, options)));
  return right(path);
}
