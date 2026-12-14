import { describe, expect, test } from "vite-plus/test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { repoFiles } from "./repo-files.ts";
import { writeTestRepo } from "../repo/write-test-repo.ts";

describe("repoFiles", () => {
  test("create writes a new file with its folders, and refuses a file that is there", async () => {
    const root = await writeTestRepo({ "a.md": "old\n" });
    const files = repoFiles(root);
    expect(files.create({ path: "x/b.md", text: "new\n" })).toStrictEqual({
      ok: true,
      value: undefined,
    });
    expect(readFileSync(join(root, "x/b.md"), "utf8")).toBe("new\n");
    expect(files.create({ path: "a.md", text: "other\n" })).toStrictEqual({
      ok: false,
      error: `EEXIST: file already exists, open '${join(root, "a.md")}'`,
    });
    expect(readFileSync(join(root, "a.md"), "utf8")).toBe("old\n");
  });

  test("replace overwrites a file", async () => {
    const root = await writeTestRepo({ "a.md": "old\n" });
    expect(repoFiles(root).replace({ path: "a.md", text: "new\n" })).toStrictEqual({
      ok: true,
      value: undefined,
    });
    expect(readFileSync(join(root, "a.md"), "utf8")).toBe("new\n");
  });

  test("remove deletes a file, and gives the reason for one that is not there", async () => {
    const root = await writeTestRepo({ "a.md": "old\n" });
    const files = repoFiles(root);
    expect(files.remove("a.md")).toStrictEqual({ ok: true, value: undefined });
    expect(existsSync(join(root, "a.md"))).toBe(false);
    expect(files.remove("a.md")).toStrictEqual({
      ok: false,
      error: `ENOENT: no such file or directory, unlink '${join(root, "a.md")}'`,
    });
  });

  test("a failed write gives the error's message", async () => {
    const root = await writeTestRepo({ "a.md": "old\n" });
    expect(repoFiles(root).replace({ path: "a.md/inside.md", text: "x" })).toStrictEqual({
      ok: false,
      error: `ENOTDIR: not a directory, open '${join(root, "a.md/inside.md")}'`,
    });
  });
});
