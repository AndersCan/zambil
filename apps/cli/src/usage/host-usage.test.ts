import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { hostUsage, usageWatchMs } from "./host-usage.ts";
import type { UsageLogFiles } from "./usage-log.ts";
import type { WatchUsageFiles } from "./watch-usage.ts";
import type { RenderWording } from "@zambil/core/render-wording";
import type { UsageEntry } from "@zambil/core/usage-entry";

const environment = { home: "/home/acme", workingFolder: "/work/web-app", cacheHome: "/cache" };

const wording: RenderWording = {
  openNote: (target) => target,
  openExpired: (target) => target,
  loadCommand: (target) => target,
};

const logPath = "/cache/zambil/usage.jsonl";

function line(note: string): string {
  return `${JSON.stringify({ at: "2026-12-11T10:00:00.000Z", repo: "/r", note, reason: "load" })}\n`;
}

function entry(note: string): UsageEntry {
  return { at: "2026-12-11T10:00:00.000Z", repo: "/r", note, reason: "load" };
}

function fakeReadFiles(text: string | undefined): { files: UsageLogFiles; readPaths: string[] } {
  const readPaths: string[] = [];
  const files: UsageLogFiles = {
    makeFolder: () => Promise.resolve(undefined),
    append: () => Promise.resolve(),
    read: (path: string) => {
      readPaths.push(path);
      return text === undefined ? Promise.reject(new Error("ENOENT")) : Promise.resolve(text);
    },
    size: () => Promise.resolve(0),
    write: () => Promise.resolve(),
    rename: () => Promise.resolve(),
  };
  return { files, readPaths };
}

interface FakeWatchLog {
  files: WatchUsageFiles;
  polled: string[];
  set: (text: string) => void;
}

function fakeWatchLog(initial: string): FakeWatchLog {
  let text = initial;
  const polled: string[] = [];
  return {
    files: {
      size: (path: string) => {
        polled.push(path);
        return Promise.resolve(new TextEncoder().encode(text).length);
      },
      readBytes: () => Promise.resolve(new TextEncoder().encode(text)),
    },
    polled,
    set: (next: string) => {
      text = next;
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("hostUsage read", () => {
  test("reads the entries of the usage log under the cache home", async () => {
    const disk = fakeReadFiles(line("deploy"));
    const source = hostUsage({ environment, wording, logFiles: disk.files });
    expect({ entries: await source.read(), readPaths: disk.readPaths }).toEqual({
      entries: [entry("deploy")],
      readPaths: [logPath],
    });
  });

  test("reads no entries when the log cannot be read", async () => {
    const disk = fakeReadFiles(undefined);
    const source = hostUsage({ environment, wording, logFiles: disk.files });
    expect({ entries: await source.read(), readPaths: disk.readPaths }).toEqual({
      entries: [],
      readPaths: [logPath],
    });
  });
});

describe("hostUsage watch", () => {
  test("reports the lines added after it starts, polls the usage log every usageWatchMs, and stops", async () => {
    const log = fakeWatchLog(line("old"));
    const seen: (readonly UsageEntry[])[] = [];
    const stop = hostUsage({ environment, wording, watchFiles: log.files }).watch((entries) => {
      seen.push(entries);
    });
    await vi.advanceTimersByTimeAsync(0);
    log.set(line("old") + line("deploy"));
    await vi.advanceTimersByTimeAsync(usageWatchMs);
    log.set(line("old") + line("deploy") + line("greet"));
    await vi.advanceTimersByTimeAsync(usageWatchMs);
    stop();
    log.set(line("old") + line("deploy") + line("greet") + line("late"));
    await vi.advanceTimersByTimeAsync(usageWatchMs * 3);
    expect({
      seen,
      polledPaths: [...new Set(log.polled)],
      polls: log.polled.length,
    }).toEqual({
      seen: [[entry("deploy")], [entry("greet")]],
      polledPaths: [logPath],
      polls: 3,
    });
  });
});
