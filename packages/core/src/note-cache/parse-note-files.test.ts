import { describe, expect, test } from "vite-plus/test";
import { left, right } from "../either.ts";
import type { NoteFile } from "../note/note-file.ts";
import type { NoteFilesIo } from "../repo/repo-file-access.ts";
import { parseNoteFiles } from "./parse-note-files.ts";

const settledMs = Date.now() - 60_000;

interface FakeNoteFilesIoOptions {
  files: Record<string, string>;
  cacheFolder: string;
}

/**
 * An in-memory note folder and cache folder. Files read as their text and stat as their times. The
 * parser's own source files read as empty text, so the parser key is stable. Nothing touches the disk.
 */
function fakeNoteFilesIo(options: FakeNoteFilesIoOptions): NoteFilesIo {
  const { cacheFolder } = options;
  const texts = new Map(Object.entries(options.files));
  const cache = new Map<string, string>();
  const missing = left(new Error("ENOENT"));
  return {
    readText(path) {
      if (path.startsWith(`${cacheFolder}/`)) {
        const text = cache.get(path);
        return text === undefined ? missing : right(text);
      }
      return right(texts.get(path) ?? "");
    },
    listFolder() {
      return right([]);
    },
    stat(path) {
      if (!texts.has(path)) return missing;
      const size = texts.get(path)?.length ?? 0;
      return right({ size, mtimeMs: settledMs, ctimeMs: settledMs });
    },
    writeText(...[path, text]: [string, string]) {
      cache.set(path, text);
      return right(undefined);
    },
  };
}

describe("parseNoteFiles", () => {
  test("reads no unchanged note file again when the cache holds its note", () => {
    const root = "/fake/repo";
    const cacheFolder = "/fake/cache";
    const names = ["a.md", "b.md"];
    const files: NoteFile[] = names.map((name) => ({
      path: name,
      name: name.slice(0, -3),
      kind: "note",
    }));
    const contents = Object.fromEntries(
      names.map((name, position) => [
        `${root}/${name}`,
        `---\ndescription: Note ${position}.\n---\n`,
      ]),
    );
    const reads: string[] = [];
    const memory = fakeNoteFilesIo({ files: contents, cacheFolder });
    const io: NoteFilesIo = {
      ...memory,
      readText(path) {
        if (path.startsWith(root)) reads.push(path);
        return memory.readText(path);
      },
    };
    const options = { root, cacheFolder, io };
    const first = parseNoteFiles(files, options);
    const firstReads = reads.splice(0);
    const second = parseNoteFiles(files, options);
    expect({
      firstReads: firstReads.map((path) => path.slice(root.length + 1)),
      secondReads: reads.map((path) => path.slice(root.length + 1)),
      second: second.notes.map((note) => note.description),
    }).toEqual({
      firstReads: names,
      secondReads: [],
      second: first.notes.map((note) => note.description),
    });
  });
});
