import { appendUsage, readUsage, usageLogMaxBytes, usageLogPath } from "./usage-log.ts";
import { describe, expect, test } from "vite-plus/test";
import type { FileTextOptions, RenameOptions, UsageLogFiles } from "./usage-log.ts";
import type { UsageEntry } from "@zambil/core/usage-entry";

interface FakeDisk {
  files: UsageLogFiles;
  texts: Map<string, string>;
  folders: string[];
}

function fakeDisk(initial: Record<string, string> = {}): FakeDisk {
  const texts = new Map(Object.entries(initial));
  const folders: string[] = [];
  function read(path: string): Promise<string> {
    const text = texts.get(path);
    return text === undefined ? Promise.reject(new Error("ENOENT")) : Promise.resolve(text);
  }
  const files: UsageLogFiles = {
    makeFolder: (path: string) => {
      folders.push(path);
      return Promise.resolve(undefined);
    },
    append: (path: string, options: FileTextOptions) => {
      texts.set(path, (texts.get(path) ?? "") + options.text);
      return Promise.resolve();
    },
    read,
    size: async (path: string) => Buffer.byteLength(await read(path)),
    write: (path: string, options: FileTextOptions) => {
      texts.set(path, options.text);
      return Promise.resolve();
    },
    rename: async (path: string, options: RenameOptions) => {
      texts.set(options.to, await read(path));
      texts.delete(path);
    },
  };
  return { files, texts, folders };
}

const entry: UsageEntry = {
  at: "2026-12-11T10:00:00.000Z",
  repo: "/home/ada/notes",
  note: "deploy",
  reason: "load",
};

const entryLine =
  '{"at":"2026-12-11T10:00:00.000Z","repo":"/home/ada/notes","note":"deploy","reason":"load"}\n';

describe("usageLogPath", () => {
  test("is usage.jsonl in the zambil folder of XDG_CACHE_HOME, or of ~/.cache", () => {
    expect([
      usageLogPath({ home: "/home/ada", workingFolder: "/", cacheHome: "/tmp/cache" }),
      usageLogPath({ home: "/home/ada", workingFolder: "/" }),
    ]).toEqual(["/tmp/cache/zambil/usage.jsonl", "/home/ada/.cache/zambil/usage.jsonl"]);
  });
});

describe("appendUsage", () => {
  test("makes the folder and appends one line per entry, after the lines already there", async () => {
    const disk = fakeDisk({ "/c/zambil/usage.jsonl": "old\n" });
    const appended = await appendUsage("/c/zambil/usage.jsonl", {
      entries: [entry, { ...entry, reason: "hook", hook: "session-start" }],
      files: disk.files,
    });
    expect({
      appended,
      folders: disk.folders,
      text: disk.texts.get("/c/zambil/usage.jsonl"),
    }).toEqual({
      appended: { ok: true, value: undefined },
      folders: ["/c/zambil"],
      text:
        'old\n{"at":"2026-12-11T10:00:00.000Z","repo":"/home/ada/notes","note":"deploy","reason":"load"}\n' +
        '{"at":"2026-12-11T10:00:00.000Z","repo":"/home/ada/notes","note":"deploy","reason":"hook","hook":"session-start"}\n',
    });
  });

  test("writes nothing for no entries", async () => {
    const disk = fakeDisk();
    await appendUsage("/c/usage.jsonl", { entries: [], files: disk.files });
    expect({ folders: disk.folders, texts: [...disk.texts] }).toEqual({ folders: [], texts: [] });
  });

  test("gives the reason when the append fails", async () => {
    const disk = fakeDisk();
    disk.files.append = () => Promise.reject(new Error("read-only file system"));
    const appended = await appendUsage("/c/usage.jsonl", { entries: [entry], files: disk.files });
    expect(appended).toEqual({ ok: false, error: "read-only file system" });
  });

  test("gives the reason when the trimmed log cannot replace the log", async () => {
    const disk = fakeDisk({ "/c/usage.jsonl": "x".repeat(usageLogMaxBytes) });
    disk.files.rename = () => Promise.reject(new Error("permission denied"));
    const appended = await appendUsage("/c/usage.jsonl", { entries: [entry], files: disk.files });
    expect(appended).toEqual({ ok: false, error: "permission denied" });
  });

  test("keeps a line that brings the kept lines to exactly half the limit", async () => {
    const filled = "x".repeat(usageLogMaxBytes / 2 - entryLine.length - 1);
    const filler = `${filled}\n`;
    const disk = fakeDisk({ "/c/usage.jsonl": filler.repeat(3) });
    await appendUsage("/c/usage.jsonl", { entries: [entry], files: disk.files });
    expect(disk.texts.get("/c/usage.jsonl")).toEqual(filler + entryLine);
  });

  test("keeps the newest whole lines that fit in half the limit once the log passes it", async () => {
    const filler = "x".repeat(999);
    const line = `${filler}\n`;
    const lines = Math.ceil(usageLogMaxBytes / line.length);
    const disk = fakeDisk({ "/c/usage.jsonl": line.repeat(lines) });
    await appendUsage("/c/usage.jsonl", { entries: [entry], files: disk.files });
    const text = disk.texts.get("/c/usage.jsonl") ?? "";
    const kept = text.split("\n").filter((each) => each !== "");
    expect({
      fits: Buffer.byteLength(text) <= usageLogMaxBytes / 2,
      last: kept.at(-1),
      count: kept.length,
      paths: [...disk.texts.keys()],
    }).toEqual({
      fits: true,
      last: '{"at":"2026-12-11T10:00:00.000Z","repo":"/home/ada/notes","note":"deploy","reason":"load"}',
      count: Math.floor((usageLogMaxBytes / 2 - entryLine.length) / line.length) + 1,
      paths: ["/c/usage.jsonl"],
    });
  });

  test("leaves a log at the limit as it is", async () => {
    const disk = fakeDisk({ "/c/usage.jsonl": "" });
    let writes = 0;
    disk.files.write = () => {
      writes += 1;
      return Promise.resolve();
    };
    disk.files.size = () => Promise.resolve(usageLogMaxBytes);
    await appendUsage("/c/usage.jsonl", { entries: [entry], files: disk.files });
    expect(writes).toBe(0);
  });
});

describe("readUsage", () => {
  test("reads the entries of the log, and none from a missing log", async () => {
    const disk = fakeDisk({
      "/c/usage.jsonl":
        '{"at":"2026-12-11T10:00:00.000Z","repo":"/home/ada/notes","note":"deploy","reason":"load"}\n',
    });
    expect([
      await readUsage("/c/usage.jsonl", { files: disk.files }),
      await readUsage("/c/missing.jsonl", { files: disk.files }),
    ]).toEqual([[entry], []]);
  });
});
