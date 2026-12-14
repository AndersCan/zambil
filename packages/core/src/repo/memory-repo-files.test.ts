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
});
