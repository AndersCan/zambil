import { describe, expect, test } from "vite-plus/test";
import { memoryRepoFiles } from "../repo/memory-repo-files.ts";
import { repoFiles } from "./repo-files.ts";

const root = "/repo";

describe("repoFiles", () => {
  test("create writes a new file with its folders, and refuses a file that is there", () => {
    const memory = memoryRepoFiles(root, { "a.md": "old\n" });
    const files = repoFiles(root, memory);
    expect(files.create({ path: "x/b.md", text: "new\n" })).toStrictEqual({
      ok: true,
      value: undefined,
    });
    expect(memory.io.readText(`${root}/x/b.md`)).toStrictEqual({ ok: true, value: "new\n" });
    expect(files.create({ path: "a.md", text: "other\n" })).toStrictEqual({
      ok: false,
      error: `EEXIST: file already exists, open '${root}/a.md'`,
    });
    expect(memory.io.readText(`${root}/a.md`)).toStrictEqual({ ok: true, value: "old\n" });
  });

  test("replace overwrites a file", () => {
    const memory = memoryRepoFiles(root, { "a.md": "old\n" });
    expect(repoFiles(root, memory).replace({ path: "a.md", text: "new\n" })).toStrictEqual({
      ok: true,
      value: undefined,
    });
    expect(memory.io.readText(`${root}/a.md`)).toStrictEqual({ ok: true, value: "new\n" });
  });

  test("remove deletes a file, and gives the reason for one that is not there", () => {
    const memory = memoryRepoFiles(root, { "a.md": "old\n" });
    const files = repoFiles(root, memory);
    expect(files.remove("a.md")).toStrictEqual({ ok: true, value: undefined });
    expect(memory.isFile(`${root}/a.md`)).toBe(false);
    expect(files.remove("a.md")).toStrictEqual({
      ok: false,
      error: `ENOENT: no such file or directory, unlink '${root}/a.md'`,
    });
  });
});
