import { describe, expect, test } from "vite-plus/test";
import { left, right } from "@zambil/core/either";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { contentHash } from "@zambil/host/content-hash";
import type { Either } from "@zambil/core/either";
import { loadRepo } from "@zambil/core/load-repo";
import { memoryRenameFiles } from "@zambil/core/memory-rename-files";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";
import type { Note } from "@zambil/core/note";
import type { RepoFiles } from "@zambil/core/repo-file-access";
import { renameNoteText } from "./rename-note-text.ts";
import type { RenameNoteTextOptions } from "./rename-note-text.ts";
import { repoFiles } from "@zambil/core/repo-files";

const root = "/repo";
const oldPath = "ops/old-name.md";
const oldText = "---\ndescription: Old note.\n---\nSelf: [[old-name]].\n";
const oldHash = contentHash(oldText);
const newPath = "ops/new-name.md";
const newText = "---\ndescription: Old note.\n---\nSelf: [[new-name]].\n";
const linkingPath = "cache/linking.md";
const linkingText =
  "See [[ops/old-name.md#Steps|see it]] and ![[ old-name ]]. Also [see](ops/old-name.md).\n";
const linkingAfter =
  "See [[ops/new-name.md#Steps|see it]] and ![[ new-name ]]. Also [see](ops/new-name.md).\n";
const unrelatedPath = "cache/unrelated.md";
const unrelatedText = "---\ndescription: Unrelated.\n---\nNothing here.\n";

function loadOrFail(files: RepoFiles): ConfigurationRepo {
  const loaded = loadRepo(root, { files });
  if (!loaded.ok) {
    throw new Error(`loadRepo failed: ${loaded.error.message}`);
  }
  return loaded.value;
}

function reloadFrom(files: RepoFiles): Either<string, ConfigurationRepo> {
  const loaded = loadRepo(root, { files });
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

function readFrom(files: RepoFiles): (path: string) => string | undefined {
  return (path) => {
    const read = files.io.readText(`${root}/${path}`);
    return read.ok ? read.value : undefined;
  };
}

interface BaseOptions {
  files: RepoFiles;
  warnings: string[];
}

function baseOptions(options: BaseOptions): RenameNoteTextOptions {
  return {
    reload: () => reloadFrom(options.files),
    read: readFrom(options.files),
    files: repoFiles(root, options.files),
    index: () => Promise.resolve(right("skipped" as const)),
    warn: (message) => {
      options.warnings.push(message);
    },
  };
}

describe("renameNoteText (contract)", () => {
  test("when the repo fails to load again, the result is refused with that message", async () => {
    const files = memoryRepoFiles(root, { [oldPath]: oldText });
    const note = noteAt(loadOrFail(files), { path: oldPath });
    const memory = memoryRenameFiles({ [oldPath]: oldText });
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      {
        ...baseOptions({ files, warnings: [] }),
        reload: () => left("the repo is broken"),
        files: memory.files,
      },
    );
    expect(result).toStrictEqual(left({ kind: "refused", message: "the repo is broken" }));
  });

  test("when the reloaded repo has no note named as the note at its path, the result is stale and nothing is written", async () => {
    const files = memoryRepoFiles(root, { [oldPath]: oldText });
    const otherFiles = memoryRepoFiles(root, { "other.md": "Other.\n" });
    const note = noteAt(loadOrFail(files), { path: oldPath });
    const memory = memoryRenameFiles({ [oldPath]: oldText });
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      {
        ...baseOptions({ files, warnings: [] }),
        reload: () => reloadFrom(otherFiles),
        files: memory.files,
      },
    );
    expect(result).toStrictEqual(left({ kind: "stale" }));
    expect(memory.calls).toStrictEqual([]);
  });

  test("when the note's file cannot be read, the result is stale and nothing is written", async () => {
    const files = memoryRepoFiles(root, { [oldPath]: oldText });
    const note = noteAt(loadOrFail(files), { path: oldPath });
    const memory = memoryRenameFiles({ [oldPath]: oldText });
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      {
        ...baseOptions({ files, warnings: [] }),
        read: () => undefined,
        files: memory.files,
      },
    );
    expect(result).toStrictEqual(left({ kind: "stale" }));
    expect(memory.calls).toStrictEqual([]);
  });

  test("when the text's hash is not expectedHash, the result is stale and nothing is written", async () => {
    const files = memoryRepoFiles(root, { [oldPath]: oldText });
    const note = noteAt(loadOrFail(files), { path: oldPath });
    const memory = memoryRenameFiles({ [oldPath]: oldText });
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: contentHash("Something else.\n") },
      {
        ...baseOptions({ files, warnings: [] }),
        files: memory.files,
      },
    );
    expect(result).toStrictEqual(left({ kind: "stale" }));
    expect(memory.calls).toStrictEqual([]);
  });

  test("a skill is refused by checkRenameName through planRename, with its message", async () => {
    const skillPath = "skills/review/SKILL.md";
    const skillText = "---\ndescription: Reviews.\n---\nBody.\n";
    const files = memoryRepoFiles(root, { [skillPath]: skillText });
    const note = noteAt(loadOrFail(files), { path: skillPath });
    const memory = memoryRenameFiles({ [skillPath]: skillText });
    const result = await renameNoteText(
      { note, newName: "reviewer", expectedHash: contentHash(skillText) },
      { ...baseOptions({ files, warnings: [] }), files: memory.files },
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
    const files = memoryRepoFiles(root, { [oldPath]: oldText });
    const note = noteAt(loadOrFail(files), { path: oldPath });
    const memory = memoryRenameFiles({ [oldPath]: oldText });
    const result = await renameNoteText(
      { note, newName: "fresh.md", expectedHash: oldHash },
      { ...baseOptions({ files, warnings: [] }), files: memory.files },
    );
    expect(result).toStrictEqual(
      left({ kind: "refused", message: 'Give the name without ".md": "fresh".' }),
    );
    expect(memory.calls).toStrictEqual([]);
  });

  test("a new name that is the old name apart from case is refused by checkRenameName, with its message", async () => {
    const files = memoryRepoFiles(root, { [oldPath]: oldText });
    const note = noteAt(loadOrFail(files), { path: oldPath });
    const memory = memoryRenameFiles({ [oldPath]: oldText });
    const result = await renameNoteText(
      { note, newName: "Old-Name", expectedHash: oldHash },
      { ...baseOptions({ files, warnings: [] }), files: memory.files },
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
    const files = memoryRepoFiles(root, { [oldPath]: oldText, [linkingPath]: linkingText });
    const note = noteAt(loadOrFail(files), { path: oldPath });
    const memory = memoryRenameFiles({ [oldPath]: oldText, [linkingPath]: linkingText });
    const result = await renameNoteText(
      { note, newName: "linking", expectedHash: oldHash },
      { ...baseOptions({ files, warnings: [] }), files: memory.files },
    );
    expect(result).toStrictEqual(
      left({ kind: "refused", message: 'The name "linking" is already used by cache/linking.md.' }),
    );
    expect(memory.calls).toStrictEqual([]);
  });

  test("a note whose file cannot be read is refused by planRename, with zambil cannot read and its path", async () => {
    const files = memoryRepoFiles(root, { [oldPath]: oldText, [linkingPath]: linkingText });
    const note = noteAt(loadOrFail(files), { path: oldPath });
    const memory = memoryRenameFiles({ [oldPath]: oldText, [linkingPath]: linkingText });
    const readAll = readFrom(files);
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      {
        ...baseOptions({ files, warnings: [] }),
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
    const files = memoryRepoFiles(root, { [oldPath]: oldText, [callerPath]: callerText });
    const note = noteAt(loadOrFail(files), { path: oldPath });
    const memory = memoryRenameFiles({ [oldPath]: oldText, [callerPath]: callerText });
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      { ...baseOptions({ files, warnings: [] }), files: memory.files },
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
    const files = memoryRepoFiles(root, { [oldPath]: oldText, [linkingPath]: expiringText });
    const note = noteAt(loadOrFail(files), { path: oldPath });
    const memory = memoryRenameFiles({ [oldPath]: oldText, [linkingPath]: expiringText });
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      { ...baseOptions({ files, warnings: [] }), files: memory.files },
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
    const files = memoryRepoFiles(root, { [oldPath]: oldText, [linkingPath]: linkingText });
    const note = noteAt(loadOrFail(files), { path: oldPath });
    const memory = memoryRenameFiles(
      { [oldPath]: oldText, [linkingPath]: linkingText },
      { failing: [`create ${newPath}`] },
    );
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      { ...baseOptions({ files, warnings: [] }), files: memory.files },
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
    const files = memoryRepoFiles(root, { [oldPath]: oldText, [linkingPath]: linkingText });
    const note = noteAt(loadOrFail(files), { path: oldPath });
    const memory = memoryRenameFiles(
      { [oldPath]: oldText, [linkingPath]: linkingText },
      { failing: [`remove ${oldPath}`] },
    );
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      { ...baseOptions({ files, warnings: [] }), files: memory.files },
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
    const files = memoryRepoFiles(root, { [oldPath]: oldText, [linkingPath]: linkingText });
    const note = noteAt(loadOrFail(files), { path: oldPath });
    const memory = memoryRenameFiles(
      { [oldPath]: oldText, [linkingPath]: linkingText },
      { failing: [`replace ${linkingPath}`] },
    );
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      { ...baseOptions({ files, warnings: [] }), files: memory.files },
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
    const files = memoryRepoFiles(root, {
      [oldPath]: oldText,
      [linkingPath]: linkingText,
      [unrelatedPath]: unrelatedText,
    });
    const note = noteAt(loadOrFail(files), { path: oldPath });
    const warnings: string[] = [];
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      baseOptions({ files, warnings }),
    );
    const readAll = readFrom(files);
    expect(result).toStrictEqual(right(newPath));
    expect(readAll(newPath)).toStrictEqual(newText);
    expect(files.isFile(`${root}/${oldPath}`)).toBe(false);
    expect(readAll(linkingPath)).toStrictEqual(linkingAfter);
    expect(readAll(unrelatedPath)).toStrictEqual(unrelatedText);
    expect(warnings).toStrictEqual([]);
  });

  test("a note with no link to the old name is not written by the rename", async () => {
    const files = memoryRepoFiles(root, {
      [oldPath]: oldText,
      [linkingPath]: linkingText,
      [unrelatedPath]: unrelatedText,
    });
    const note = noteAt(loadOrFail(files), { path: oldPath });
    const memory = memoryRenameFiles({
      [oldPath]: oldText,
      [linkingPath]: linkingText,
      [unrelatedPath]: unrelatedText,
    });
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      { ...baseOptions({ files, warnings: [] }), files: memory.files },
    );
    expect(result).toStrictEqual(right(newPath));
    expect(memory.calls).toStrictEqual([
      `create ${newPath}`,
      `replace ${linkingPath}`,
      `remove ${oldPath}`,
    ]);
  });

  test("when the index refuses after a good rename, the rename still gives the new path and warns with the reason", async () => {
    const files = memoryRepoFiles(root, { [oldPath]: oldText, [linkingPath]: linkingText });
    const note = noteAt(loadOrFail(files), { path: oldPath });
    const warnings: string[] = [];
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      {
        ...baseOptions({ files, warnings }),
        index: () => Promise.resolve(left("the index is locked")),
      },
    );
    expect(result).toStrictEqual(right(newPath));
    expect(warnings).toStrictEqual([
      "ops/new-name.md: warning: zambil cannot add the note to the index for similar notes: the index is locked",
    ]);
  });

  test("when the index throws after a good rename, the rename still gives the new path and warns with the error's message", async () => {
    const files = memoryRepoFiles(root, { [oldPath]: oldText, [linkingPath]: linkingText });
    const note = noteAt(loadOrFail(files), { path: oldPath });
    const warnings: string[] = [];
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      {
        ...baseOptions({ files, warnings }),
        index: () => Promise.reject(new Error("disk full")),
      },
    );
    expect(result).toStrictEqual(right(newPath));
    expect(warnings).toStrictEqual([
      "ops/new-name.md: warning: zambil cannot add the note to the index for similar notes: disk full",
    ]);
  });

  test("when the repo fails to load after a good rename, the rename still gives the new path and warns with the reason", async () => {
    const files = memoryRepoFiles(root, { [oldPath]: oldText, [linkingPath]: linkingText });
    const note = noteAt(loadOrFail(files), { path: oldPath });
    const warnings: string[] = [];
    let loads = 0;
    const result = await renameNoteText(
      { note, newName: "new-name", expectedHash: oldHash },
      {
        ...baseOptions({ files, warnings }),
        reload: () => {
          loads += 1;
          return loads === 1 ? reloadFrom(files) : left("the repo is broken");
        },
      },
    );
    expect(result).toStrictEqual(right(newPath));
    expect(warnings).toStrictEqual([
      "ops/new-name.md: warning: zambil cannot add the note to the index for similar notes: the repo is broken",
    ]);
  });
});
