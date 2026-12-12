import { describe, expect, test } from "vite-plus/test";
import {
  readShownNotes,
  removeOldSessionFiles,
  removeShownNotes,
  sessionFileMaxAge,
  writeShownNotes,
} from "./session-file.ts";
import type { SessionFileDisk } from "./session-file.ts";

const now = new Date(2026, 10, 27, 9, 0);

/** A disk whose every call fails with `message`, except the calls that `overrides` replace. */
function failingDisk(message: string, overrides: Partial<SessionFileDisk> = {}): SessionFileDisk {
  const disk: SessionFileDisk = {
    readFile: () => failure(message),
    writeFile: () => failure(message),
    rename: () => failure(message),
    remove: () => failure(message),
    makeFolder: () => failure(message),
    readFolder: () => failure(message),
    modifiedMs: () => failure(message),
  };
  return { ...disk, ...overrides };
}

function failure(message: string): Promise<never> {
  return Promise.reject(new Error(message));
}

describe("writeShownNotes when the disk fails", () => {
  test("a folder that cannot be made gives the reason and writes nothing", async () => {
    const written: string[] = [];
    const disk = failingDisk("makeFolder failed", {
      writeFile: (path) => {
        written.push(path);
        return Promise.resolve();
      },
    });
    const result = await writeShownNotes("/cache/zambil/sessions/s1.json", {
      shown: { a: "v1" },
      disk,
    });
    expect(result).toEqual({ ok: false, error: "makeFolder failed" });
    expect(written).toEqual([]);
  });

  test("a file that cannot be written gives the reason and does not rename", async () => {
    const renamed: string[] = [];
    const disk = failingDisk("writeFile failed", {
      makeFolder: () => Promise.resolve(),
      rename: () => {
        renamed.push("rename");
        return Promise.resolve();
      },
    });
    const result = await writeShownNotes("/cache/zambil/sessions/s1.json", {
      shown: { a: "v1" },
      disk,
    });
    expect(result).toEqual({ ok: false, error: "writeFile failed" });
    expect(renamed).toEqual([]);
  });

  test("a rename that fails removes the temporary file and gives the reason", async () => {
    const removed: string[] = [];
    const disk = failingDisk("rename failed", {
      makeFolder: () => Promise.resolve(),
      writeFile: () => Promise.resolve(),
      remove: (path) => {
        removed.push(path);
        return Promise.resolve();
      },
    });
    const path = "/cache/zambil/sessions/s1.json";
    const result = await writeShownNotes(path, { shown: { a: "v1" }, disk });
    expect(result).toEqual({ ok: false, error: "rename failed" });
    expect(removed).toEqual([`${path}.${process.pid}.tmp`]);
  });
});

describe("removeShownNotes when the disk fails", () => {
  test("a file that cannot be removed gives the reason", async () => {
    const disk = failingDisk("remove failed");
    expect(await removeShownNotes("/cache/zambil/sessions/s1.json", { disk })).toEqual({
      ok: false,
      error: "remove failed",
    });
  });
});

describe("removeOldSessionFiles when the disk fails", () => {
  test("a folder that cannot be read is left alone", async () => {
    const removed: string[] = [];
    const disk = failingDisk("readFolder failed", {
      remove: (path) => {
        removed.push(path);
        return Promise.resolve();
      },
    });
    await expect(
      removeOldSessionFiles("/cache/zambil/sessions", { now, disk }),
    ).resolves.toBeUndefined();
    expect(removed).toEqual([]);
  });

  test("a file whose age cannot be read stays", async () => {
    const removed: string[] = [];
    const disk = failingDisk("modifiedMs failed", {
      readFolder: () => Promise.resolve(["old.json"]),
      remove: (path) => {
        removed.push(path);
        return Promise.resolve();
      },
    });
    await removeOldSessionFiles("/cache/zambil/sessions", { now, disk });
    expect(removed).toEqual([]);
  });

  test("a file exactly as old as the limit stays, and one a millisecond older goes", async () => {
    const removed: string[] = [];
    const disk = failingDisk("unused", {
      readFolder: () => Promise.resolve(["edge.json", "older.json"]),
      modifiedMs: (path) =>
        Promise.resolve(now.getTime() - sessionFileMaxAge - (path.endsWith("older.json") ? 1 : 0)),
      remove: (path) => {
        removed.push(path);
        return Promise.resolve();
      },
    });
    await removeOldSessionFiles("/cache/zambil/sessions", { now, disk });
    expect(removed).toEqual(["/cache/zambil/sessions/older.json"]);
  });

  test("an old file that cannot be removed stays and the other old files are still removed", async () => {
    const removed: string[] = [];
    const disk = failingDisk("remove failed", {
      readFolder: () => Promise.resolve(["stuck.json", "gone.json"]),
      modifiedMs: () => Promise.resolve(now.getTime() - sessionFileMaxAge - 1000),
      remove: (path) => {
        if (path.endsWith("stuck.json")) return Promise.reject(new Error("remove failed"));
        removed.push(path);
        return Promise.resolve();
      },
    });
    await removeOldSessionFiles("/cache/zambil/sessions", { now, disk });
    expect(removed).toEqual(["/cache/zambil/sessions/gone.json"]);
  });
});

describe("readShownNotes when the disk fails", () => {
  test("a file that cannot be read means no notes", async () => {
    const disk = failingDisk("readFile failed");
    expect(await readShownNotes("/cache/zambil/sessions/s1.json", { disk })).toEqual({});
  });
});
