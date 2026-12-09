import { describe, expect, test } from "vite-plus/test";
import { existsSync, readFileSync } from "node:fs";
import { left, right } from "@zambil/core/either";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { contentHash } from "@zambil/host/content-hash";
import type { Either } from "@zambil/core/either";
import { join } from "node:path";
import { loadRepo } from "@zambil/core/load-repo";
import { memoryRenameFiles } from "@zambil/core/memory-rename-files";
import type { Note } from "@zambil/core/note";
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
const linkingText =
  "See [[ops/old-name.md#Steps|see it]] and ![[ old-name ]]. Also [see](ops/old-name.md).\n";
const linkingAfter =
  "See [[ops/new-name.md#Steps|see it]] and ![[ new-name ]]. Also [see](ops/old-name.md).\n";
const unrelatedPath = "cache/unrelated.md";
const unrelatedText = "---\ndescription: Unrelated.\n---\nNothing here.\n";

function loadOrFail(root: string): ConfigurationRepo {
  const loaded = loadRepo(root);
  if (!loaded.ok) {
    throw new Error(`loadRepo failed: ${loaded.error.message}`);
  }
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
  if (found === undefined) {
    throw new Error(`no note at ${options.path}`);
  }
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

interface BaseOptions {
  root: string;
  warnings: string[];
}

function baseOptions(options: BaseOptions): RenameNoteTextOptions {
  return {
    reload: () => reloadFrom(options.root),
    read: readFrom(options.root),
    files: repoFiles(options.root),
    index: () => Promise.resolve(right("skipped" as const)),
    warn: (message) => {
      options.warnings.push(message);
    },
  };
}

describe("renameNoteText (contract)", () => {
  test("when the repo fails to load again, the result is refused with that message", async () => {
    const root = await writeTestRepo({ [oldPath]: oldText });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    const memory = memoryRenameFiles({ [oldPath]: oldText });
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      {
        ...baseOptions({ root, warnings: [] }),
        reload: () => left("the repo is broken"),
        files: memory.files,
      },
    );
    expect(result).toStrictEqual(left({ kind: "refused", message: "the repo is broken" }));
  });

  test("when the reloaded repo has no note named as the note at its path, the result is stale and nothing is written", async () => {
    const root = await writeTestRepo({ [oldPath]: oldText });
    const otherRoot = await writeTestRepo({ "other.md": "Other.\n" });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    const memory = memoryRenameFiles({ [oldPath]: oldText });
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      {
        ...baseOptions({ root, warnings: [] }),
        reload: () => reloadFrom(otherRoot),
        files: memory.files,
      },
    );
    expect(result).toStrictEqual(left({ kind: "stale" }));
    expect(memory.calls).toStrictEqual([]);
  });

  test("when the note's file cannot be read, the result is stale and nothing is written", async () => {
    const root = await writeTestRepo({ [oldPath]: oldText });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    const memory = memoryRenameFiles({ [oldPath]: oldText });
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      {
        ...baseOptions({ root, warnings: [] }),
        read: () => undefined,
        files: memory.files,
      },
    );
    expect(result).toStrictEqual(left({ kind: "stale" }));
    expect(memory.calls).toStrictEqual([]);
  });

  test("when the text's hash is not expectedHash, the result is stale and nothing is written", async () => {
    const root = await writeTestRepo({ [oldPath]: oldText });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    const memory = memoryRenameFiles({ [oldPath]: oldText });
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: contentHash("Something else.\n") },
      {
        ...baseOptions({ root, warnings: [] }),
        files: memory.files,
      },
    );
    expect(result).toStrictEqual(left({ kind: "stale" }));
    expect(memory.calls).toStrictEqual([]);
  });

  test("a skill is refused by checkRenameName through planRename, with its message", async () => {
    const skillPath = "skills/review/SKILL.md";
    const skillText = "---\ndescription: Reviews.\n---\nBody.\n";
    const root = await writeTestRepo({ [skillPath]: skillText });
    const note = noteAt(loadOrFail(root), { path: skillPath });
    const memory = memoryRenameFiles({ [skillPath]: skillText });
    const result = await renameNoteText(
      { note, newName: "reviewer", expectedHash: contentHash(skillText) },
      { ...baseOptions({ root, warnings: [] }), files: memory.files },
    );
    expect(result).toStrictEqual(
      left({
        kind: "refused",
        message:
          "skills/review/SKILL.md is a skill, and a skill takes the name of its folder. Rename the folder instead.",
      }),
    );
    expect(memory.calls).toStrictEqual([]);
  });

  test("a new name with a .md ending is refused by checkNewName through checkRenameName, with its message", async () => {
    const root = await writeTestRepo({ [oldPath]: oldText });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    const memory = memoryRenameFiles({ [oldPath]: oldText });
    const result = await renameNoteText(
      { note, newName: "fresh.md", expectedHash: oldHash },
      { ...baseOptions({ root, warnings: [] }), files: memory.files },
    );
    expect(result).toStrictEqual(
      left({ kind: "refused", message: 'Give the name without ".md": "fresh".' }),
    );
    expect(memory.calls).toStrictEqual([]);
  });

  test("a new name that is the old name apart from case is refused by checkRenameName, with its message", async () => {
    const root = await writeTestRepo({ [oldPath]: oldText });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    const memory = memoryRenameFiles({ [oldPath]: oldText });
    const result = await renameNoteText(
      { note, newName: "Old-Name", expectedHash: oldHash },
      { ...baseOptions({ root, warnings: [] }), files: memory.files },
    );
    expect(result).toStrictEqual(
      left({
        kind: "refused",
        message: '"Old-Name" is the name the note has now, apart from case. Pick another name.',
      }),
    );
    expect(memory.calls).toStrictEqual([]);
  });

  test("a new name that another note uses is refused by checkRenameName, with the paths that use it", async () => {
    const root = await writeTestRepo({ [oldPath]: oldText, [linkingPath]: linkingText });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    const memory = memoryRenameFiles({ [oldPath]: oldText, [linkingPath]: linkingText });
    const result = await renameNoteText(
      { note, newName: "linking", expectedHash: oldHash },
      { ...baseOptions({ root, warnings: [] }), files: memory.files },
    );
    expect(result).toStrictEqual(
      left({ kind: "refused", message: 'The name "linking" is already used by cache/linking.md.' }),
    );
    expect(memory.calls).toStrictEqual([]);
  });

  test("a note whose file cannot be read is refused by planRename, with zambil cannot read and its path", async () => {
    const root = await writeTestRepo({ [oldPath]: oldText, [linkingPath]: linkingText });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    const memory = memoryRenameFiles({ [oldPath]: oldText, [linkingPath]: linkingText });
    const readAll = readFrom(root);
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      {
        ...baseOptions({ root, warnings: [] }),
        read: (path) => (path === linkingPath ? undefined : readAll(path)),
        files: memory.files,
      },
    );
    expect(result).toStrictEqual(
      left({ kind: "refused", message: "zambil cannot read cache/linking.md." }),
    );
    expect(memory.calls).toStrictEqual([]);
  });

  test("a rename that leaves another note invalid is refused by planRename, with the new errors of that note", async () => {
    const callerPath = "agents/caller.md";
    const callerText = '---\nagent: true\nname: "[[old-name]]"\ndescription: Calls.\n---\nBody.\n';
    const root = await writeTestRepo({ [oldPath]: oldText, [callerPath]: callerText });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    const memory = memoryRenameFiles({ [oldPath]: oldText, [callerPath]: callerText });
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      { ...baseOptions({ root, warnings: [] }), files: memory.files },
    );
    expect(result).toStrictEqual(
      left({
        kind: "refused",
        message:
          'The rename would make agents/caller.md invalid: `name` is "[[new-name]]", but an agent takes its filename: "caller".',
      }),
    );
    expect(memory.calls).toStrictEqual([]);
  });

  test("a rename that leaves a when-expired naming the old name without a link is refused by planRename, with its message", async () => {
    const expiringText =
      '---\ndescription: Linking.\nexpires: "2030-01-01"\nwhen-expired: old-name\n---\nBody.\n';
    const root = await writeTestRepo({ [oldPath]: oldText, [linkingPath]: expiringText });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    const memory = memoryRenameFiles({ [oldPath]: oldText, [linkingPath]: expiringText });
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      { ...baseOptions({ root, warnings: [] }), files: memory.files },
    );
    expect(result).toStrictEqual(
      left({
        kind: "refused",
        message:
          'cache/linking.md names "old-name" in when-expired without [[ ]]. Write it as "[[old-name]]" first.',
      }),
    );
    expect(memory.calls).toStrictEqual([]);
  });

  test("when the new file cannot be created, the result is refused by applyRename with its message and nothing is undone", async () => {
    const root = await writeTestRepo({ [oldPath]: oldText, [linkingPath]: linkingText });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    const memory = memoryRenameFiles(
      { [oldPath]: oldText, [linkingPath]: linkingText },
      { failing: [`create ${newPath}`] },
    );
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      { ...baseOptions({ root, warnings: [] }), files: memory.files },
    );
    expect(result).toStrictEqual(
      left({
        kind: "refused",
        message: "zambil cannot write ops/new-name.md: create failed. Nothing was changed.",
      }),
    );
    expect(memory.calls).toStrictEqual([`create ${newPath}`]);
  });

  test("when the old file cannot be removed, applyRename undoes the rewrites and the new file, and says nothing was changed", async () => {
    const root = await writeTestRepo({ [oldPath]: oldText, [linkingPath]: linkingText });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    const memory = memoryRenameFiles(
      { [oldPath]: oldText, [linkingPath]: linkingText },
      { failing: [`remove ${oldPath}`] },
    );
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      { ...baseOptions({ root, warnings: [] }), files: memory.files },
    );
    expect(result).toStrictEqual(
      left({
        kind: "refused",
        message: "zambil cannot remove ops/old-name.md: remove failed. Nothing was changed.",
      }),
    );
    expect(memory.calls).toStrictEqual([
      `create ${newPath}`,
      `replace ${linkingPath}`,
      `remove ${oldPath}`,
      `replace ${linkingPath}`,
      `remove ${newPath}`,
    ]);
  });

  test("when a rewrite cannot be written and cannot be put back, applyRename lists the file that could not be put back", async () => {
    const root = await writeTestRepo({ [oldPath]: oldText, [linkingPath]: linkingText });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    const memory = memoryRenameFiles(
      { [oldPath]: oldText, [linkingPath]: linkingText },
      { failing: [`replace ${linkingPath}`] },
    );
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      { ...baseOptions({ root, warnings: [] }), files: memory.files },
    );
    expect(result).toStrictEqual(
      left({
        kind: "refused",
        message:
          "zambil cannot write cache/linking.md: replace failed. These files could not be put back: cache/linking.md (replace failed).",
      }),
    );
    expect(memory.calls).toStrictEqual([
      `create ${newPath}`,
      `replace ${linkingPath}`,
      `replace ${linkingPath}`,
      `remove ${newPath}`,
    ]);
  });

  test("a good rename gives the new path, writes the new file, removes the old one and rewrites the links in the notes", async () => {
    const root = await writeTestRepo({
      [oldPath]: oldText,
      [linkingPath]: linkingText,
      [unrelatedPath]: unrelatedText,
    });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    const warnings: string[] = [];
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      baseOptions({ root, warnings }),
    );
    expect(result).toStrictEqual(right(newPath));
    expect(readFileSync(join(root, newPath), "utf8")).toStrictEqual(newText);
    expect(existsSync(join(root, oldPath))).toBe(false);
    expect(readFileSync(join(root, linkingPath), "utf8")).toStrictEqual(linkingAfter);
    expect(readFileSync(join(root, unrelatedPath), "utf8")).toStrictEqual(unrelatedText);
    expect(warnings).toStrictEqual([]);
  });

  test("a note with no link to the old name is not written by the rename", async () => {
    const root = await writeTestRepo({
      [oldPath]: oldText,
      [linkingPath]: linkingText,
      [unrelatedPath]: unrelatedText,
    });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    const memory = memoryRenameFiles({
      [oldPath]: oldText,
      [linkingPath]: linkingText,
      [unrelatedPath]: unrelatedText,
    });
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      { ...baseOptions({ root, warnings: [] }), files: memory.files },
    );
    expect(result).toStrictEqual(right(newPath));
    expect(memory.calls).toStrictEqual([
      `create ${newPath}`,
      `replace ${linkingPath}`,
      `remove ${oldPath}`,
    ]);
  });

  test("when the index refuses after a good rename, the rename still gives the new path and warns with the reason", async () => {
    const root = await writeTestRepo({ [oldPath]: oldText, [linkingPath]: linkingText });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    const warnings: string[] = [];
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      {
        ...baseOptions({ root, warnings }),
        index: () => Promise.resolve(left("the index is locked")),
      },
    );
    expect(result).toStrictEqual(right(newPath));
    expect(warnings).toStrictEqual([
      "ops/new-name.md: warning: zambil cannot add the note to the index for similar notes: the index is locked",
    ]);
  });

  test("when the index throws after a good rename, the rename still gives the new path and warns with the error's message", async () => {
    const root = await writeTestRepo({ [oldPath]: oldText, [linkingPath]: linkingText });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    const warnings: string[] = [];
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      {
        ...baseOptions({ root, warnings }),
        index: () => Promise.reject(new Error("disk full")),
      },
    );
    expect(result).toStrictEqual(right(newPath));
    expect(warnings).toStrictEqual([
      "ops/new-name.md: warning: zambil cannot add the note to the index for similar notes: disk full",
    ]);
  });

  test("when the repo fails to load after a good rename, the rename still gives the new path and warns with the reason", async () => {
    const root = await writeTestRepo({ [oldPath]: oldText, [linkingPath]: linkingText });
    const note = noteAt(loadOrFail(root), { path: oldPath });
    const warnings: string[] = [];
    let loads = 0;
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      {
        ...baseOptions({ root, warnings }),
        reload: () => {
          loads += 1;
          return loads === 1 ? reloadFrom(root) : left("the repo is broken");
        },
      },
    );
    expect(result).toStrictEqual(right(newPath));
    expect(warnings).toStrictEqual([
      "ops/new-name.md: warning: zambil cannot add the note to the index for similar notes: the repo is broken",
    ]);
  });
});
