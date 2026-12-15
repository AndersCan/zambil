import type { LockDisk } from "./index-lock.ts";
import type { NoteIndexDisk } from "./note-index-file.ts";

/** The index files and the lock files of a test, all kept in memory, so that no test writes to the real disk. */
export interface MemoryIndexDisks {
  files: Map<string, Uint8Array>;
  indexDisk: NoteIndexDisk;
  lockDisk: LockDisk;
}

/**
 * Disks over a map from path to bytes, for a test. A lock is never busy, and renaming a missing file does
 * nothing: a test of a busy lock or a failed write passes its own fake.
 */
export function memoryIndexDisks(): MemoryIndexDisks {
  const files = new Map<string, Uint8Array>();
  const indexDisk: NoteIndexDisk = {
    readBytes: (path) => files.get(path),
    writeBytes: (path, bytes) => {
      files.set(path, bytes);
      return Promise.resolve();
    },
    makeFolder: () => Promise.resolve(),
    rename: (source, target) => {
      const bytes = files.get(source);
      if (bytes !== undefined) {
        files.delete(source);
        files.set(target, bytes);
      }
      return Promise.resolve();
    },
    remove: (path) => {
      files.delete(path);
      return Promise.resolve();
    },
  };
  const lockDisk: LockDisk = {
    createExclusive: (path) => {
      files.set(path, new Uint8Array());
      return Promise.resolve();
    },
    mtimeMs: () => Promise.resolve(Date.now()),
    remove: (path) => {
      files.delete(path);
      return Promise.resolve();
    },
    makeFolder: () => Promise.resolve(),
  };
  return { files, indexDisk, lockDisk };
}
