import { describe, expect, test } from "vite-plus/test";
import { filesOf, loadRepo, unsafeDiskRepoFiles } from "./load-repo.ts";
import { memoryRepoFiles } from "./memory-repo-files.ts";

const root = "/zambil/repo";

describe("loadRepo", () => {
  test("skips node_modules and reports a SKILL.md in the repo root", () => {
    const files = memoryRepoFiles(root, {
      "SKILL.md": "Not in a folder.",
      "node_modules/package/README.md": "Not a note.",
      "notes/a.md": "A note.",
    });
    const loaded = loadRepo(root, { files });
    const summary = loaded.ok
      ? { names: loaded.value.notes.map((note) => note.name), problems: loaded.value.problems }
      : loaded.error;
    expect(summary).toEqual({
      names: ["a"],
      problems: [
        {
          severity: "error",
          path: "SKILL.md",
          message:
            "SKILL.md belongs in a skill folder, such as `skills/<name>/SKILL.md`, not in the repo root",
        },
      ],
    });
  });

  test("tells a missing root apart from a file in its place", () => {
    const files = memoryRepoFiles(root, { "notes.md": "" });
    const roots = ["/no/such/zambil/repo", `${root}/notes.md`];
    const kinds = roots.map((path) => {
      const loaded = loadRepo(path, { files });
      return loaded.ok ? "loaded" : loaded.error.kind;
    });
    expect(kinds).toEqual(["missing-root", "not-a-folder"]);
  });

  test("returns the files object it was given as repo.files", () => {
    const files = memoryRepoFiles(root, { "notes/a.md": "A note." });
    const loaded = loadRepo(root, { files });
    expect(loaded.ok && loaded.value.files).toBe(files);
  });

  test("filesOf gives the repo's own files, and the real disk for a repo without them", () => {
    const files = memoryRepoFiles(root, { "notes/a.md": "A note." });
    expect(filesOf({ files })).toBe(files);
    expect(filesOf({})).toBe(unsafeDiskRepoFiles);
  });
});
