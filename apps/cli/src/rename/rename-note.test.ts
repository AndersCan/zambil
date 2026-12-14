import { describe, expect, test } from "vite-plus/test";
import { join } from "node:path";
import { loadRepo } from "@zambil/core/load-repo";
import { renameNote } from "./rename-note.ts";
import { repoFiles } from "@zambil/core/repo-files";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";
import type { RepoFiles } from "@zambil/core/repo-file-access";

const ROOT = "/repo";

interface NoteOptions {
  body: string;
}

function note(description: string, options: NoteOptions): string {
  return `---\ndescription: ${description}\n---\n\n${options.body}\n`;
}

/** The text of a file in the memory repo, or `undefined` when it is not there. */
interface TextOfOptions {
  path: string;
}

function textOf(files: RepoFiles, options: TextOfOptions): string | undefined {
  const read = files.io.readText(join(ROOT, options.path));
  return read.ok ? read.value : undefined;
}

interface RenameInOptions {
  name: string;
  newName: string;
}

function renameIn(files: RepoFiles, options: RenameInOptions) {
  const repo = loadRepo(ROOT, { files });
  if (!repo.ok) throw new Error("the test repo does not load");
  return renameNote(repo.value, {
    name: options.name,
    newName: options.newName,
    read: (path) => textOf(files, { path }),
    isUtf8: () => true,
    files: repoFiles(ROOT, files),
  });
}

describe("renameNote", () => {
  test("renames the note and rewrites a link to it in another note", () => {
    const files = memoryRepoFiles(ROOT, {
      "notes/draft-plan.md": note("A draft plan.", { body: "# Draft" }),
      "notes/roadmap.md": note("The roadmap.", { body: "Next: [[draft-plan]]." }),
    });
    const result = renameIn(files, { name: "draft-plan", newName: "plan" });
    expect({
      result,
      roadmap: textOf(files, { path: "notes/roadmap.md" }),
      oldExists: files.io.readText(join(ROOT, "notes/draft-plan.md")).ok,
      newText: textOf(files, { path: "notes/plan.md" }),
    }).toStrictEqual({
      result: { ok: true, value: { to: "notes/plan.md", updatedNotes: 1 } },
      roadmap: note("The roadmap.", { body: "Next: [[plan]]." }),
      oldExists: false,
      newText: note("A draft plan.", { body: "# Draft" }),
    });
  });

  test("counts the renamed note when its own link to itself is rewritten", () => {
    const files = memoryRepoFiles(ROOT, {
      "notes/draft.md": note("A draft.", { body: "I am [[draft]]" }),
    });
    const result = renameIn(files, { name: "draft", newName: "plan" });
    expect({
      result,
      text: textOf(files, { path: "notes/plan.md" }),
    }).toStrictEqual({
      result: { ok: true, value: { to: "notes/plan.md", updatedNotes: 1 } },
      text: note("A draft.", { body: "I am [[plan]]" }),
    });
  });

  test("does not count a note whose text did not change", () => {
    const files = memoryRepoFiles(ROOT, {
      "notes/draft.md": note("A draft.", { body: "# Draft" }),
      "notes/roadmap.md": note("The roadmap.", { body: "Hello." }),
    });
    const result = renameIn(files, { name: "draft", newName: "plan" });
    expect(result).toStrictEqual({ ok: true, value: { to: "notes/plan.md", updatedNotes: 0 } });
  });

  test("gives an error and writes nothing for an unknown note", () => {
    const files = memoryRepoFiles(ROOT, {
      "notes/roadmap.md": note("The roadmap.", { body: "Hello." }),
    });
    const result = renameIn(files, { name: "missing", newName: "plan" });
    expect({ result, text: textOf(files, { path: "notes/roadmap.md" }) }).toStrictEqual({
      result: { ok: false, error: 'No note is named "missing".' },
      text: note("The roadmap.", { body: "Hello." }),
    });
  });

  test("gives an error and keeps both notes when the new name is taken", () => {
    const files = memoryRepoFiles(ROOT, {
      "notes/draft-plan.md": note("A draft plan.", { body: "# Draft" }),
      "notes/roadmap.md": note("The roadmap.", { body: "Next: [[draft-plan]]." }),
    });
    const result = renameIn(files, { name: "draft-plan", newName: "roadmap" });
    expect({
      ok: result.ok,
      draft: textOf(files, { path: "notes/draft-plan.md" }),
      roadmap: textOf(files, { path: "notes/roadmap.md" }),
    }).toStrictEqual({
      ok: false,
      draft: note("A draft plan.", { body: "# Draft" }),
      roadmap: note("The roadmap.", { body: "Next: [[draft-plan]]." }),
    });
  });

  test("gives an error and writes nothing when the name is used by more than one note", () => {
    const files = memoryRepoFiles(ROOT, {
      "notes/draft-plan.md": note("A draft plan.", { body: "# Draft" }),
      "archive/draft-plan.md": note("An old draft plan.", { body: "# Old" }),
      "notes/roadmap.md": note("The roadmap.", { body: "Next: [[draft-plan]]." }),
    });
    const result = renameIn(files, { name: "draft-plan", newName: "plan" });
    expect({
      ok: result.ok,
      error: result.ok ? "" : result.error,
      draft: textOf(files, { path: "notes/draft-plan.md" }),
      old: textOf(files, { path: "archive/draft-plan.md" }),
      roadmap: textOf(files, { path: "notes/roadmap.md" }),
      newExists: files.io.readText(join(ROOT, "notes/plan.md")).ok,
    }).toStrictEqual({
      ok: false,
      error: expect.stringContaining('The name "draft-plan" is used by more than one note:'),
      draft: note("A draft plan.", { body: "# Draft" }),
      old: note("An old draft plan.", { body: "# Old" }),
      roadmap: note("The roadmap.", { body: "Next: [[draft-plan]]." }),
      newExists: false,
    });
  });

  test("gives an error and writes nothing for an invalid new name", () => {
    const files = memoryRepoFiles(ROOT, {
      "notes/draft-plan.md": note("A draft plan.", { body: "# Draft" }),
    });
    const result = renameIn(files, { name: "draft-plan", newName: "bad/name" });
    expect({
      ok: result.ok,
      draft: textOf(files, { path: "notes/draft-plan.md" }),
    }).toStrictEqual({ ok: false, draft: note("A draft plan.", { body: "# Draft" }) });
  });
});
