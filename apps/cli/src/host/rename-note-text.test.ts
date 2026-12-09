import { describe, expect, test } from "vite-plus/test";
import { left, right } from "@zambil/core/either";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { contentHash } from "@zambil/host/content-hash";
import type { Either } from "@zambil/core/either";
import { join } from "node:path";
import { loadRepo } from "@zambil/core/load-repo";
import { memoryRenameFiles } from "@zambil/core/memory-rename-files";
import type { Note } from "@zambil/core/note";
import { readFileSync } from "node:fs";
import { renameNoteText } from "./rename-note-text.ts";
import type { RenameNoteTextOptions } from "./rename-note-text.ts";
import { repoFiles } from "@zambil/core/repo-files";
import { writeTestRepo } from "@zambil/core/write-test-repo";

const oldPath = "ops/old-name.md";
const oldText = "---\ndescription: Old note.\n---\nSelf: [[old-name]].\n";
const oldHash = contentHash(oldText);
const newPath = "ops/new-name.md";
const newText = "---\ndescription: Old note.\n---\nSelf: [[new-name]].\n";
const linkingPath = "cache/linking.md";
const linkingText = "See [[old-name]].\n";

function loadOrFail(root: string): ConfigurationRepo {
  const loaded = loadRepo(root);
  if (!loaded.ok) throw new Error(`loadRepo failed: ${loaded.error.message}`);
  return loaded.value;
}

function reloadFrom(root: string): Either<string, ConfigurationRepo> {
  const loaded = loadRepo(root);
  return loaded.ok ? right(loaded.value) : left(loaded.error.message);
}

interface NoteAtOptions {
  path: string;
}

function noteAt(repo: ConfigurationRepo, options: NoteAtOptions): Note {
  const found = repo.notes.find((note) => note.path === options.path);
  if (found === undefined) throw new Error(`no note at ${options.path}`);
  return found;
}

function readFrom(root: string): (path: string) => string | undefined {
  return (path) => {
    try {
      return readFileSync(join(root, path), "utf8");
    } catch {
      return undefined;
    }
  };
}

describe("renameNoteText", () => {
  test("a good rename indexes the repo as reloaded after the write, and warns about nothing", async () => {
    const root = await writeTestRepo({ [oldPath]: oldText, [linkingPath]: linkingText });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    const warnings: string[] = [];
    const indexedPaths: string[][] = [];
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      {
        reload: () => reloadFrom(root),
        read: readFrom(root),
        files: repoFiles(root),
        index: (repo) => {
          const paths: string[] = [];
          for (const entry of repo.notes) paths.push(entry.path);
          paths.sort();
          indexedPaths.push(paths);
          return Promise.resolve(right("skipped" as const));
        },
        warn: (message) => warnings.push(message),
      },
    );
    expect({ result, indexedPaths, warnings }).toStrictEqual({
      result: right(newPath),
      indexedPaths: [[linkingPath, newPath]],
      warnings: [],
    });
  });

  test("a root-level note is renamed in place, and its links elsewhere are rewritten", async () => {
    const root = await writeTestRepo({ "old-name.md": oldText, [linkingPath]: linkingText });
    const note = noteAt(loadOrFail(root), { path: "old-name.md" });
    const memory = memoryRenameFiles({ "old-name.md": oldText, [linkingPath]: linkingText });
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      {
        reload: () => reloadFrom(root),
        read: readFrom(root),
        files: memory.files,
        index: () => Promise.resolve(right("skipped" as const)),
        warn: () => undefined,
      },
    );
    expect(result).toStrictEqual(right("new-name.md"));
    expect(memory.calls).toStrictEqual([
      "create new-name.md",
      `replace ${linkingPath}`,
      "remove old-name.md",
    ]);
  });

  test("the links are planned from the text whose hash was checked, not from a second read", async () => {
    const root = await writeTestRepo({ [oldPath]: oldText, [linkingPath]: linkingText });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    const memory = memoryRenameFiles({ [oldPath]: oldText, [linkingPath]: linkingText });
    const readAll = readFrom(root);
    let reads = 0;
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      {
        reload: () => reloadFrom(root),
        read: (path) => {
          reads += 1;
          return path === oldPath && reads > 1 ? "Changed after the check.\n" : readAll(path);
        },
        files: memory.files,
        index: () => Promise.resolve(right("skipped" as const)),
        warn: () => undefined,
      },
    );
    expect(result).toStrictEqual(right(newPath));
    expect(memory.contents.get(newPath)).toStrictEqual(newText);
  });

  test("a refused rename does not index the repo or warn", async () => {
    const root = await writeTestRepo({ [oldPath]: oldText });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    const warnings: string[] = [];
    let indexCalls = 0;
    const result = await renameNoteText(
      { note, newName: "fresh.md", expectedHash: oldHash },
      {
        reload: () => reloadFrom(root),
        read: readFrom(root),
        files: repoFiles(root),
        index: () => {
          indexCalls += 1;
          return Promise.resolve(right("skipped" as const));
        },
        warn: (message) => warnings.push(message),
      },
    );
    expect({ result, indexCalls, warnings }).toStrictEqual({
      result: left({ kind: "refused", message: 'Give the name without ".md": "fresh".' }),
      indexCalls: 0,
      warnings: [],
    });
  });

  test("a stale rename does not reach the index", async () => {
    const root = await writeTestRepo({ [oldPath]: oldText });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    let indexCalls = 0;
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: contentHash("Other.\n") },
      {
        reload: () => reloadFrom(root),
        read: readFrom(root),
        files: repoFiles(root),
        index: () => {
          indexCalls += 1;
          return Promise.resolve(right("skipped" as const));
        },
        warn: () => undefined,
      },
    );
    expect({ result, indexCalls }).toStrictEqual({
      result: left({ kind: "stale" }),
      indexCalls: 0,
    });
  });

  test("a note with the same name at another path in the reloaded repo is stale and nothing is written", async () => {
    const movedRoot = await writeTestRepo({ "cache/old-name.md": oldText });
    const note = noteAt(loadOrFail(movedRoot), { path: "cache/old-name.md" });
    const memory = memoryRenameFiles({ [oldPath]: oldText });
    const result = await renameNoteText(
      { note: { ...note, path: oldPath }, newName: "new-name", expectedHash: oldHash },
      {
        reload: () => reloadFrom(movedRoot),
        read: () => oldText,
        files: memory.files,
        index: () => Promise.resolve(right("skipped" as const)),
        warn: () => undefined,
      },
    );
    expect({ result, calls: memory.calls }).toStrictEqual({
      result: left({ kind: "stale" }),
      calls: [],
    });
  });

  test("an index that rejects with a non-Error reports its text as the reason", async () => {
    const root = await writeTestRepo({ [oldPath]: oldText });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    const warnings: string[] = [];
    const options: RenameNoteTextOptions = {
      reload: () => reloadFrom(root),
      read: readFrom(root),
      files: repoFiles(root),
      index: () => Promise.reject("locked"),
      warn: (message) => warnings.push(message),
    };
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      options,
    );
    expect({ result, warnings }).toStrictEqual({
      result: right(newPath),
      warnings: [
        "ops/new-name.md: warning: zambil cannot add the note to the index for similar notes: locked",
      ],
    });
  });
});
