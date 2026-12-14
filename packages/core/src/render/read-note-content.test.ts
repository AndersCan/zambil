import { describe, expect, test } from "vite-plus/test";
import { right } from "../either.ts";
import { loadRepo } from "../repo/load-repo.ts";
import { memoryRepoFiles } from "../repo/memory-repo-files.ts";
import { readNoteContent } from "./read-note-content.ts";

const root = "/repo";
const noteText = "---\ndescription: A.\n---\nBody text.\n";

function loadNote() {
  const loaded = loadRepo(root, { files: memoryRepoFiles(root, { "a.md": noteText }) });
  if (!loaded.ok) throw new Error("the memory repo did not load");
  const note = loaded.value.notes.find((candidate) => candidate.name === "a");
  if (note === undefined) throw new Error("the note a was not loaded");
  return { repo: loaded.value, note };
}

describe("readNoteContent", () => {
  test("reads the note text after the frontmatter from the repo's files", () => {
    const { repo, note } = loadNote();
    const content = readNoteContent(note, { root: repo.root, files: repo.files });
    expect(content).toEqual(right("Body text.\n"));
  });

  test("fails when the note's file is not in the files it is read from", () => {
    const { repo, note } = loadNote();
    const content = readNoteContent(note, {
      root: repo.root,
      files: memoryRepoFiles(root, {}),
    });
    expect(content.ok).toBe(false);
  });
});
