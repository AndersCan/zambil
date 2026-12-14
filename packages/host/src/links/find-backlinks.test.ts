import { describe, expect, test } from "vite-plus/test";
import { findBacklinks } from "./find-backlinks.ts";
import type { FindBacklinksOptions } from "./find-backlinks.ts";
import { loadRepo } from "@zambil/core/load-repo";
import type { Note } from "@zambil/core/note";
import { memoryRepoFiles } from "@zambil/core/memory-repo-files";

interface LoadedFilesOptions {
  files: Record<string, string>;
  target: string;
}

interface LoadedFiles {
  note: Note;
  options: FindBacklinksOptions;
}

/** The loaded repo of these files, and the note at `target`, ready for `findBacklinks`. */
function loadFiles(options: LoadedFilesOptions): LoadedFiles {
  const files = memoryRepoFiles("/repo", options.files);
  const loaded = loadRepo("/repo", { files });
  if (!loaded.ok) throw new Error(loaded.error.message);
  const { notes, names } = loaded.value;
  const note = notes.find((candidate) => candidate.path === options.target);
  if (note === undefined) throw new Error(`no note at ${options.target}`);
  function read(path: string): string | undefined {
    const text = files.io.readText(path);
    return text.ok ? text.value : undefined;
  }
  return { note, options: { repo: { notes, names }, read } };
}

describe("findBacklinks", () => {
  test("returns the note objects of repo.notes that link to the target", () => {
    const { note, options } = loadFiles({
      files: { "deploy.md": "Deploy.\n", "a.md": "See [[deploy]].\n" },
      target: "deploy.md",
    });
    const [source] = options.repo.notes.filter((candidate) => candidate.path === "a.md");
    expect(findBacklinks(note, options)).toStrictEqual([source]);
  });

  test("a note that links only to another note is not a backlink", () => {
    const { note, options } = loadFiles({
      files: { "deploy.md": "Deploy.\n", "other.md": "Other.\n", "a.md": "See [[other]].\n" },
      target: "deploy.md",
    });
    expect(findBacklinks(note, options)).toStrictEqual([]);
  });

  test("a link to a name no note has counts for nothing", () => {
    const { note, options } = loadFiles({
      files: { "deploy.md": "Deploy.\n", "a.md": "See [[nothing-here]].\n" },
      target: "deploy.md",
    });
    expect(findBacklinks(note, options)).toStrictEqual([]);
  });

  test("an alias that two notes share links to neither", () => {
    const { note, options } = loadFiles({
      files: {
        "deploy.md": "---\naliases: [ship]\n---\nDeploy.\n",
        "ops.md": "---\naliases: [ship]\n---\nOps.\n",
        "a.md": "See [[ship]].\n",
      },
      target: "deploy.md",
    });
    expect(findBacklinks(note, options)).toStrictEqual([]);
  });

  test("an empty file links to nothing", () => {
    const { note, options } = loadFiles({
      files: { "deploy.md": "Deploy.\n", "a.md": "" },
      target: "deploy.md",
    });
    expect(findBacklinks(note, options)).toStrictEqual([]);
  });

  test("a repo with only the note has no backlinks", () => {
    const { note, options } = loadFiles({
      files: { "deploy.md": "[[deploy]]\n" },
      target: "deploy.md",
    });
    expect(findBacklinks(note, options)).toStrictEqual([]);
  });
});
