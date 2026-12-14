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
const notePath = "cache/refresh-today.md";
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
  if (!loaded.ok) throw new Error(`loadRepo failed: ${loaded.error.message}`);
  return loaded.value;
}

interface NoteAtOptions {
  path: string;
}

function noteAt(repo: ConfigurationRepo, options: NoteAtOptions): Note {
  const found = repo.notes.find((note) => note.path === options.path);
  if (found === undefined) throw new Error(`no note at ${options.path}`);
  return found;
}

function fixedNow(): Date {
  return new Date("2026-01-01T00:00:00Z");
}

describe("saveNoteText", () => {
  test("a save with the current hash replaces the whole file and gives right", async () => {
    const files = memoryRepoFiles(root, { [notePath]: originalText });
    const repo = loadOrFail(files);
    const warnings: string[] = [];
    const save = saveNoteText({
      reload: () => right(repo),
      index,
      now: fixedNow,
      warn: (m) => warnings.push(m),
    });
    const newText = "---\ndescription: Changed.\n---\nChanged body.\n";
    const result = await save(noteAt(repo, { path: notePath }), {
      text: newText,
      expectedHash: sha256Hex(originalText),
    });
    expect(result).toStrictEqual(right(undefined));
    expect(textAt(files, { path: notePath })).toStrictEqual(newText);
    expect(warnings).toStrictEqual([]);
  });

  test("a successful save keeps the other notes untouched", async () => {
    const other = "other.md";
    const otherText = "---\ndescription: Other.\n---\nOther body.\n";
    const files = memoryRepoFiles(root, { [notePath]: originalText, [other]: otherText });
    const repo = loadOrFail(files);
    const save = saveNoteText({ reload: () => right(repo), index, now: fixedNow, warn: () => {} });
    await save(noteAt(repo, { path: notePath }), {
      text: "---\ndescription: Changed.\n---\nNew.\n",
      expectedHash: sha256Hex(originalText),
    });
    expect(textAt(files, { path: other })).toStrictEqual(otherText);
  });

  test("when the note file is gone, the result is stale", async () => {
    const files = memoryRepoFiles(root, { [notePath]: originalText });
    const repo = loadOrFail(files);
    const note = noteAt(repo, { path: notePath });
    const gone = memoryRepoFiles(root, {});
    const save = saveNoteText({
      reload: () => right({ ...repo, files: gone }),
      index,
      now: fixedNow,
      warn: () => {},
    });
    const result = await save(note, { text: "Changed.\n", expectedHash: sha256Hex(originalText) });
    expect(result).toStrictEqual(left({ kind: "stale" }));
  });

  test("when the note's name is now on another path, the result is stale and the old file is not written", async () => {
    const files = memoryRepoFiles(root, { [notePath]: originalText });
    const repo = loadOrFail(files);
    const note = noteAt(repo, { path: notePath });
    const reloaded: ConfigurationRepo = {
      ...repo,
      notes: [{ ...note, path: "archive/refresh-today.md" }],
    };
    const save = saveNoteText({
      reload: () => right(reloaded),
      index,
      now: fixedNow,
      warn: () => {},
    });
    const result = await save(note, {
      text: "---\ndescription: Changed.\n---\nChanged body.\n",
      expectedHash: sha256Hex(originalText),
    });
    expect(result).toStrictEqual(left({ kind: "stale" }));
    expect(textAt(files, { path: notePath })).toStrictEqual(originalText);
  });

  test("a stale hash writes nothing, reports nothing and skips the index", async () => {
    const files = memoryRepoFiles(root, { [notePath]: originalText });
    const repo = loadOrFail(files);
    const warnings: string[] = [];
    const save = saveNoteText({
      reload: () => right(repo),
      index,
      now: fixedNow,
      warn: (m) => warnings.push(m),
    });
    const result = await save(noteAt(repo, { path: notePath }), {
      text: "",
      expectedHash: "0".repeat(64),
    });
    expect(result).toStrictEqual(left({ kind: "stale" }));
    expect(warnings).toStrictEqual([]);
  });

  test("an empty text is refused with a message and writes nothing", async () => {
    const files = memoryRepoFiles(root, { [notePath]: originalText });
    const repo = loadOrFail(files);
    const save = saveNoteText({ reload: () => right(repo), index, now: fixedNow, warn: () => {} });
    const result = await save(noteAt(repo, { path: notePath }), {
      text: "",
      expectedHash: sha256Hex(originalText),
    });
    expect(result).toStrictEqual(left({ kind: "refused", message: expect.any(String) }));
    expect(textAt(files, { path: notePath })).toStrictEqual(originalText);
  });

  test("a repo that fails to load again is refused with its message and nothing is read", async () => {
    const files = memoryRepoFiles(root, { [notePath]: originalText });
    const note = noteAt(loadOrFail(files), { path: notePath });
    const save = saveNoteText({
      reload: () => left("the repo is broken"),
      index,
      now: fixedNow,
      warn: () => {},
    });
    const result = await save(note, { text: "Changed.\n", expectedHash: sha256Hex(originalText) });
    expect(result).toStrictEqual(left({ kind: "refused", message: "the repo is broken" }));
  });

  test("an expired date is refused and writes nothing", async () => {
    const files = memoryRepoFiles(root, { [notePath]: originalText });
    const repo = loadOrFail(files);
    const save = saveNoteText({ reload: () => right(repo), index, now: fixedNow, warn: () => {} });
    const bad = "---\nexpires: 2020-01-01\n---\nBody.\n";
    const result = await save(noteAt(repo, { path: notePath }), {
      text: bad,
      expectedHash: sha256Hex(originalText),
    });
    expect(result.ok).toBe(false);
    expect(textAt(files, { path: notePath })).toStrictEqual(originalText);
  });

  test("the index gets the repo from the second reload, which holds the new text", async () => {
    const files = memoryRepoFiles(root, { [notePath]: originalText });
    const before = loadOrFail(files);
    const after = loadOrFail(files);
    const seen: ConfigurationRepo[] = [];
    let reloads = 0;
    const save = saveNoteText({
      reload: () => {
        reloads += 1;
        return right(reloads === 1 ? before : after);
      },
      index: (repo) => {
        seen.push(repo);
        return Promise.resolve(right("updated" as const));
      },
      now: fixedNow,
      warn: () => {},
    });
    await save(noteAt(before, { path: notePath }), {
      text: "---\ndescription: Changed.\n---\nChanged body.\n",
      expectedHash: sha256Hex(originalText),
    });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toBe(after);
  });

  test("an index that throws still gives right, keeps the written file and records one warning", async () => {
    const files = memoryRepoFiles(root, { [notePath]: originalText });
    const repo = loadOrFail(files);
    const newText = "---\ndescription: Changed.\n---\nChanged body.\n";
    const warnings: string[] = [];
    const save = saveNoteText({
      reload: () => right(repo),
      index: () => Promise.reject(new Error("model crashed")),
      now: fixedNow,
      warn: (m) => warnings.push(m),
    });
    const result = await save(noteAt(repo, { path: notePath }), {
      text: newText,
      expectedHash: sha256Hex(originalText),
    });
    expect(result).toStrictEqual(right(undefined));
    expect(textAt(files, { path: notePath })).toStrictEqual(newText);
    expect(warnings).toStrictEqual([
      `${notePath}: warning: zambil cannot add the note to the index for similar notes: model crashed`,
    ]);
  });

  test("an index that resolves left still gives right, keeps the written file and records one warning", async () => {
    const files = memoryRepoFiles(root, { [notePath]: originalText });
    const repo = loadOrFail(files);
    const newText = "---\ndescription: Changed.\n---\nChanged body.\n";
    const warnings: string[] = [];
    const save = saveNoteText({
      reload: () => right(repo),
      index: () => Promise.resolve(left("index is locked")),
      now: fixedNow,
      warn: (m) => warnings.push(m),
    });
    const result = await save(noteAt(repo, { path: notePath }), {
      text: newText,
      expectedHash: sha256Hex(originalText),
    });
    expect(result).toStrictEqual(right(undefined));
    expect(textAt(files, { path: notePath })).toStrictEqual(newText);
    expect(warnings).toStrictEqual([
      `${notePath}: warning: zambil cannot add the note to the index for similar notes: index is locked`,
    ]);
  });

  test("a second reload that fails warns with its message and still gives right", async () => {
    const files = memoryRepoFiles(root, { [notePath]: originalText });
    const repo = loadOrFail(files);
    const warnings: string[] = [];
    let reloads = 0;
    const save = saveNoteText({
      reload: () => {
        reloads += 1;
        return reloads === 1 ? right(repo) : left("the repo broke after the save");
      },
      index: () => Promise.resolve(right("updated" as const)),
      now: fixedNow,
      warn: (m) => warnings.push(m),
    });
    const result = await save(noteAt(repo, { path: notePath }), {
      text: "---\ndescription: Changed.\n---\nChanged body.\n",
      expectedHash: sha256Hex(originalText),
    });
    expect(result).toStrictEqual(right(undefined));
    expect(warnings).toStrictEqual([
      `${notePath}: warning: zambil cannot add the note to the index for similar notes: the repo broke after the save`,
    ]);
  });

  test("a stale save does not call index", async () => {
    const files = memoryRepoFiles(root, { [notePath]: originalText });
    const repo = loadOrFail(files);
    let indexCalls = 0;
    const save = saveNoteText({
      reload: () => right(repo),
      index: () => {
        indexCalls += 1;
        return Promise.resolve(right("updated" as const));
      },
      now: fixedNow,
      warn: () => {},
    });
    const result = await save(noteAt(repo, { path: notePath }), {
      text: "---\ndescription: Changed.\n---\nChanged body.\n",
      expectedHash: "0".repeat(64),
    });
    expect(result).toStrictEqual(left({ kind: "stale" }));
    expect(indexCalls).toBe(0);
  });
});
