import { describe, expect, test } from "vite-plus/test";
import { left, right } from "@zambil/core/either";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { createHash } from "node:crypto";
import { loadRepo } from "@zambil/core/load-repo";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";
import type { RepoFiles } from "@zambil/core/repo-file-access";
import type { Note } from "@zambil/core/note";
import { saveNoteText } from "./save-note-text.ts";

const root = "/repo";
const notePathText = "cache/refresh-today.md";
const originalText = "---\ndescription: Refresh today.\n---\nBody text.\n";
function index() {
  return Promise.resolve(right("skipped" as const));
}

interface TextAtOptions {
  path: string;
}

function textAt(files: RepoFiles, options: TextAtOptions): string {
  const read = files.io.readText(`${root}/${options.path}`);
  if (!read.ok) throw new Error(`no file at ${options.path}`);
  return read.value;
}

function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function loadOrFail(files: RepoFiles): ConfigurationRepo {
  const loaded = loadRepo(root, { files });
  if (!loaded.ok) {
    throw new Error(`loadRepo failed: ${loaded.error.message}`);
  }
  return loaded.value;
}

interface NoteAtOptions {
  path: string;
}

function noteAt(repo: ConfigurationRepo, options: NoteAtOptions): Note {
  const found = repo.notes.find((note) => note.path === options.path);
  if (found === undefined) {
    throw new Error(`no note at ${options.path}`);
  }
  return found;
}

function fixedNow(): Date {
  return new Date("2026-01-01T00:00:00Z");
}

describe("saveNoteText (contract)", () => {
  test("when the repo fails to load again, the result is refused with that message", async () => {
    const files = memoryRepoFiles(root, { [notePathText]: originalText });
    const note = noteAt(loadOrFail(files), { path: notePathText });
    const save = saveNoteText({
      reload: () => left("the repo is broken"),
      index,
      now: fixedNow,
      warn: () => {},
    });
    const result = await save(note, {
      text: "Changed.\n",
      expectedHash: sha256Hex(originalText),
    });
    expect(result).toStrictEqual(left({ kind: "refused", message: "the repo is broken" }));
  });

  test("when the file's hash is not expectedHash, the result is stale and nothing is written", async () => {
    const files = memoryRepoFiles(root, { [notePathText]: originalText });
    const repo = loadOrFail(files);
    const note = noteAt(repo, { path: notePathText });
    const save = saveNoteText({
      reload: () => right(repo),
      index,
      now: fixedNow,
      warn: () => {},
    });
    const result = await save(note, { text: "Changed.\n", expectedHash: "0".repeat(64) });
    expect(result).toStrictEqual(left({ kind: "stale" }));
    expect(textAt(files, { path: notePathText })).toStrictEqual(originalText);
  });

  test("a refusal from saveNote is refused with its message and writes nothing", async () => {
    const files = memoryRepoFiles(root, { [notePathText]: originalText });
    const repo = loadOrFail(files);
    const note = noteAt(repo, { path: notePathText });
    const save = saveNoteText({
      reload: () => right(repo),
      index,
      now: fixedNow,
      warn: () => {},
    });
    const result = await save(note, {
      text: "",
      expectedHash: sha256Hex(originalText),
    });
    expect(result).toStrictEqual(left({ kind: "refused", message: expect.any(String) }));
    expect(textAt(files, { path: notePathText })).toStrictEqual(originalText);
  });

  test("a save with the current hash writes the new text and gives right", async () => {
    const files = memoryRepoFiles(root, { [notePathText]: originalText });
    const repo = loadOrFail(files);
    const note = noteAt(repo, { path: notePathText });
    const newText = "---\ndescription: Changed.\n---\nChanged body.\n";
    const save = saveNoteText({
      reload: () => right(repo),
      index,
      now: fixedNow,
      warn: () => {},
    });
    const result = await save(note, { text: newText, expectedHash: sha256Hex(originalText) });
    expect(result).toStrictEqual(right(undefined));
    expect(textAt(files, { path: notePathText })).toMatch(/Changed body\./);
  });
});
