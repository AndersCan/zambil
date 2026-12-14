import { describe, expect, test } from "vite-plus/test";
import { memoryIndexDisks } from "./memory-index-disks.ts";
import type { NoteIndex } from "./parse-note-index.ts";
import { formatNoteIndex } from "./parse-note-index.ts";
import { noteIndexPath, readNoteIndex, writeNoteIndex } from "./note-index-file.ts";

const cacheFolder = "/cache";
const modelKey = "topics@1";

function indexOf(root: string): NoteIndex {
  return { modelKey, root, vectors: new Map([["deploy", Float32Array.from([1, 0])]]) };
}

describe("readNoteIndex", () => {
  test("reads the index written for the same root", async () => {
    const { indexDisk } = memoryIndexDisks();
    await writeNoteIndex(indexOf("/repo"), { cacheFolder, disk: indexDisk });
    const read = readNoteIndex("/repo", { cacheFolder, modelKey, disk: indexDisk });
    expect(read.vectors.size).toBe(1);
  });

  test("ignores an index whose root differs from the requested root", () => {
    const { files, indexDisk } = memoryIndexDisks();
    // A file at the path of /repo-a that holds an index of /repo-b, as after a hash collision.
    files.set(noteIndexPath("/repo-a", { cacheFolder }), formatNoteIndex(indexOf("/repo-b")));
    const read = readNoteIndex("/repo-a", { cacheFolder, modelKey, disk: indexDisk });
    expect({ root: read.root, size: read.vectors.size }).toEqual({ root: "/repo-a", size: 0 });
  });
});

describe("writeNoteIndex", () => {
  test("removes the JSON index that an older zambil wrote for the same root", async () => {
    const { files, indexDisk } = memoryIndexDisks();
    const jsonPath = noteIndexPath("/repo", { cacheFolder }).replace(/\.index$/, ".json");
    files.set(jsonPath, new Uint8Array([123, 125]));
    await writeNoteIndex(indexOf("/repo"), { cacheFolder, disk: indexDisk });
    expect(files.has(jsonPath)).toBe(false);
    expect(files.has(noteIndexPath("/repo", { cacheFolder }))).toBe(true);
  });
});
