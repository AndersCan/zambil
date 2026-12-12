import { describe, expect, test } from "vite-plus/test";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  readShownNotes,
  removeOldSessionFiles,
  removeShownNotes,
  sessionFileMaxAge,
  unsafeDiskSessionFiles,
  writeShownNotes,
} from "./session-file.ts";

describe("unsafeDiskSessionFiles on the real disk", () => {
  test("writes, moves, reads, ages and removes a session file", async () => {
    const folder = await mkdtemp(join(tmpdir(), "zambil-session-file-"));
    const sessions = join(folder, "zambil", "sessions");
    const path = join(sessions, "s1.json");
    const result = await writeShownNotes(path, {
      shown: { a: "v1" },
      disk: unsafeDiskSessionFiles,
    });
    expect(result).toEqual({ ok: true, value: undefined });
    expect(await readFile(path, "utf8")).toBe('{"notes":{"a":"v1"}}\n');
    expect(await unsafeDiskSessionFiles.readFolder(sessions)).toEqual(["s1.json"]);
    const modified = await unsafeDiskSessionFiles.modifiedMs(path);
    expect(modified).toBe((await stat(path)).mtimeMs);
    expect(await readShownNotes(path)).toEqual({ a: "v1" });
    await removeOldSessionFiles(sessions, {
      now: new Date(modified + sessionFileMaxAge + 1000),
      disk: unsafeDiskSessionFiles,
    });
    expect(await unsafeDiskSessionFiles.readFolder(sessions)).toEqual([]);
    expect(await removeShownNotes(path)).toEqual({ ok: true, value: undefined });
  });
});
