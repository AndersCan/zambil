import { describe, expect, test } from "vite-plus/test";
import type { FolderEntry } from "./repo-file-access.ts";
import { memoryRepoFiles } from "./memory-repo-files.ts";

const root = "/zambil/repo";

function listed(entries: FolderEntry[]) {
  return entries.map((entry) => [entry.name, entry.isFile(), entry.isDirectory()]);
}

describe("memoryRepoFiles", () => {
  test("lists the direct children of a folder, with folders implied by file paths", () => {
    const files = memoryRepoFiles(root, {
      "a.md": "A",
      "coding/ts.md": "T",
      "coding/deep/x.md": "X",
    });
    const top = files.readFolder(root);
    const coding = files.readFolder(`${root}/coding`);
    expect([top.ok && listed(top.value), coding.ok && listed(coding.value)]).toEqual([
      [
        ["a.md", true, false],
        ["coding", false, true],
      ],
      [
        ["ts.md", true, false],
        ["deep", false, true],
      ],
    ]);
  });

  test("reports a missing folder as ENOENT and a file as ENOTDIR", () => {
    const files = memoryRepoFiles(root, { "a.md": "A" });
    const codes = [`${root}/missing`, "/elsewhere", `${root}/a.md`].map((path) => {
      const listing = files.readFolder(path);
      if (listing.ok) return "listed";
      return listing.error instanceof Error && "code" in listing.error
        ? listing.error.code
        : "other";
    });
    expect(codes).toEqual(["ENOENT", "ENOENT", "ENOTDIR"]);
  });

  test("counts a file's size in bytes, not UTF-16 units", () => {
    const files = memoryRepoFiles(root, { "e.md": "é" });
    const stat = files.io.stat(`${root}/e.md`);
    expect(stat.ok && stat.value.size).toBe(2);
  });

  test("reads, stats, lists and writes files, and a write is seen by later reads", () => {
    const files = memoryRepoFiles(root, { "coding/ts.md": "TypeScript" });
    const path = `${root}/coding/ts.md`;
    const read = files.io.readText(path);
    const stat = files.io.stat(path);
    const names = files.io.listFolder(`${root}/coding`);
    const missing = files.io.readText(`${root}/nope.md`);
    const missingFolder = files.io.listFolder(`${root}/nope`);
    files.io.writeText(`${root}/new.md`, "New");
    const after = files.readFolder(root);
    expect({
      read: read.ok && read.value,
      size: stat.ok && stat.value.size,
      names: names.ok && names.value,
      missing: missing.ok,
      missingFolder: missingFolder.ok,
      after: after.ok && listed(after.value),
    }).toEqual({
      read: "TypeScript",
      size: 10,
      names: ["ts.md"],
      missing: false,
      missingFolder: false,
      after: [
        ["coding", false, true],
        ["new.md", true, false],
      ],
    });
  });

  test("says whether a path is a file: a folder implied by file paths and a missing path are not", () => {
    const files = memoryRepoFiles(root, { "a.md": "A", "sub/b.md": "B" });
    const checks = [`${root}/a.md`, `${root}/sub`, `${root}/missing.md`].map((path) =>
      files.isFile(path),
    );
    expect(checks).toEqual([true, false, false]);
  });

  test("says what a path is: the root and implied folders are folders, a file is other, the rest is missing", () => {
    const files = memoryRepoFiles(root, { "a.md": "A", "sub/b.md": "B" });
    const states = [root, `${root}/sub`, `${root}/a.md`, `${root}/missing`].map((path) =>
      files.folderState(path),
    );
    expect(states).toEqual(["folder", "folder", "other", "missing"]);
  });

  test("create fails with EEXIST and keeps the text when a file is there", () => {
    const files = memoryRepoFiles(root, { "a.md": "old" });
    const result = files.writeNote(`${root}/a.md`, { text: "new", mode: "create" });
    const read = files.io.readText(`${root}/a.md`);
    expect({
      ok: result.ok,
      code:
        !result.ok && result.error instanceof Error && "code" in result.error && result.error.code,
      text: read.ok && read.value,
    }).toEqual({ ok: false, code: "EEXIST", text: "old" });
  });

  test("create stores a new file, and replace overwrites an existing one, both seen by io.readText", () => {
    const files = memoryRepoFiles(root, { "a.md": "old" });
    const created = files.writeNote(`${root}/new.md`, { text: "fresh", mode: "create" });
    const replaced = files.writeNote(`${root}/a.md`, { text: "replaced", mode: "replace" });
    const newText = files.io.readText(`${root}/new.md`);
    const oldText = files.io.readText(`${root}/a.md`);
    expect({
      created: created.ok,
      replaced: replaced.ok,
      newText: newText.ok && newText.value,
      oldText: oldText.ok && oldText.value,
    }).toEqual({ created: true, replaced: true, newText: "fresh", oldText: "replaced" });
  });

  test("removes a file, and a second remove fails with ENOENT", () => {
    const files = memoryRepoFiles(root, { "a.md": "A" });
    const path = `${root}/a.md`;
    const first = files.removeFile(path);
    const second = files.removeFile(path);
    expect({
      first: first.ok,
      isFile: files.isFile(path),
      code:
        !second.ok && second.error instanceof Error && "code" in second.error && second.error.code,
    }).toEqual({ first: true, isFile: false, code: "ENOENT" });
  });
});
