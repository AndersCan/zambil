import { describe, expect, test } from "vite-plus/test";
import { memoryRenameFiles } from "./memory-rename-files.ts";

describe("memoryRenameFiles", () => {
  test("records each call and keeps the files in the map", () => {
    const memory = memoryRenameFiles({ "a.md": "a" });
    memory.files.create({ path: "b.md", text: "b" });
    memory.files.replace({ path: "a.md", text: "A" });
    memory.files.remove("b.md");
    expect(memory.calls).toStrictEqual(["create b.md", "replace a.md", "remove b.md"]);
    expect([...memory.contents]).toStrictEqual([["a.md", "A"]]);
  });

  test("a failing call changes nothing and says which kind failed", () => {
    const memory = memoryRenameFiles({ "a.md": "a" }, { failing: ["replace a.md"] });
    expect(memory.files.replace({ path: "a.md", text: "A" })).toStrictEqual({
      ok: false,
      error: "replace failed",
    });
    expect(memory.contents.get("a.md")).toBe("a");
  });

  test("a failing create or remove gives its failure and changes nothing", () => {
    const memory = memoryRenameFiles({ "a.md": "a" }, { failing: ["create b.md", "remove a.md"] });
    const created = memory.files.create({ path: "b.md", text: "b" });
    const removed = memory.files.remove("a.md");
    expect({ created, removed, files: [...memory.contents] }).toStrictEqual({
      created: { ok: false, error: "create failed" },
      removed: { ok: false, error: "remove failed" },
      files: [["a.md", "a"]],
    });
  });

  test("a call listed with #n fails only its n-th time", () => {
    const memory = memoryRenameFiles({ "a.md": "a" }, { failing: ["replace a.md #2"] });
    const first = memory.files.replace({ path: "a.md", text: "A" });
    const second = memory.files.replace({ path: "a.md", text: "B" });
    expect({ first, second, text: memory.contents.get("a.md") }).toStrictEqual({
      first: { ok: true, value: undefined },
      second: { ok: false, error: "replace failed" },
      text: "A",
    });
  });

  test("create of a file that is there and remove of one that is not fail", () => {
    const memory = memoryRenameFiles({ "a.md": "a" });
    expect(memory.files.create({ path: "a.md", text: "x" })).toStrictEqual({
      ok: false,
      error: "already exists",
    });
    expect(memory.files.remove("b.md")).toStrictEqual({ ok: false, error: "no such file" });
  });
});
