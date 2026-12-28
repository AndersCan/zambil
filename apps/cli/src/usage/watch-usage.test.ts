import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import type { UsageEntry } from "@zambil/core/usage-entry";
import { watchUsage } from "./watch-usage.ts";
import type { WatchUsageFiles } from "./watch-usage.ts";

interface FakeLog {
  files: WatchUsageFiles;
  set: (text: string | undefined) => void;
}

function fakeLog(initial: string | undefined): FakeLog {
  let text = initial;
  function bytes(): Promise<Uint8Array> {
    if (text === undefined) return Promise.reject(new Error("ENOENT"));
    return Promise.resolve(new TextEncoder().encode(text));
  }
  return {
    files: {
      size: async () => (await bytes()).length,
      readBytes: bytes,
    },
    set: (next: string | undefined) => {
      text = next;
    },
  };
}

interface LineOptions {
  at?: string;
}

function line(note: string, options: LineOptions = {}): string {
  const at = options.at ?? "2026-12-11T10:00:00.000Z";
  const json = JSON.stringify({ at, repo: "/r", note, reason: "load" });
  return `${json}\n`;
}

function entry(note: string, options: LineOptions = {}): UsageEntry {
  return { at: options.at ?? "2026-12-11T10:00:00.000Z", repo: "/r", note, reason: "load" };
}

/** The watch starts at 09:00, so a line written at 10:00 is new and one at 08:00 is old. */
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-11T09:00:00.000Z"));
});

function refuse(): Promise<never> {
  return Promise.reject(Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" }));
}

afterEach(() => {
  vi.useRealTimers();
});

describe("watchUsage", () => {
  test("reports only the whole lines added after it starts", async () => {
    const log = fakeLog(line("old"));
    const seen: (readonly UsageEntry[])[] = [];
    const stop = watchUsage("/c/usage.jsonl", {
      intervalMs: 100,
      files: log.files,
      onEntries: (entries) => seen.push(entries),
    });
    await vi.advanceTimersByTimeAsync(0);
    log.set(line("old") + line("deploy") + line("greet") + '{"at":"2026');
    await vi.advanceTimersByTimeAsync(100);
    log.set(line("old") + line("deploy") + line("greet") + line("half"));
    await vi.advanceTimersByTimeAsync(100);
    stop();
    log.set(line("old") + line("deploy") + line("greet") + line("half") + line("late"));
    await vi.advanceTimersByTimeAsync(300);
    expect(seen).toEqual([[entry("deploy"), entry("greet")], [entry("half")]]);
  });

  test("goes on from the new end of a log that was trimmed, and from empty when there was none", async () => {
    const log = fakeLog(undefined);
    const seen: (readonly UsageEntry[])[] = [];
    watchUsage("/c/usage.jsonl", {
      intervalMs: 100,
      files: log.files,
      onEntries: (entries) => seen.push(entries),
    });
    await vi.advanceTimersByTimeAsync(0);
    log.set(line("first") + line("second"));
    await vi.advanceTimersByTimeAsync(100);
    log.set(line("second"));
    await vi.advanceTimersByTimeAsync(100);
    log.set(line("second") + line("third"));
    await vi.advanceTimersByTimeAsync(100);
    expect(seen).toEqual([[entry("first"), entry("second")], [entry("third")]]);
  });

  test("reports the lines after the last one it reported when a trim kept it, and skips a log that lost it", async () => {
    const log = fakeLog(line("aaaa") + line("b"));
    const seen: (readonly UsageEntry[])[] = [];
    watchUsage("/c/usage.jsonl", {
      intervalMs: 100,
      files: log.files,
      onEntries: (entries) => seen.push(entries),
    });
    await vi.advanceTimersByTimeAsync(0);
    log.set(line("b") + line("c"));
    await vi.advanceTimersByTimeAsync(100);
    log.set(line("qqqq") + line("c") + line("d"));
    await vi.advanceTimersByTimeAsync(100);
    log.set(line("x") + line("y") + line("v"));
    await vi.advanceTimersByTimeAsync(100);
    log.set(line("x") + line("y") + line("v") + line("w"));
    await vi.advanceTimersByTimeAsync(100);
    expect(seen).toEqual([[entry("c")], [entry("d")], [entry("w")]]);
  });

  test("reports no line twice after a read that failed", async () => {
    const log = fakeLog(line("old"));
    const readings: UsageEntry[][] = [];
    let isFailing = false;
    const stop = watchUsage("/c/usage.jsonl", {
      intervalMs: 100,
      files: {
        size: log.files.size,
        readBytes: (path) =>
          isFailing ? Promise.reject(new Error("EMFILE")) : log.files.readBytes(path),
      },
      onEntries: (entries) => readings.push([...entries]),
    });
    await vi.advanceTimersByTimeAsync(100);
    isFailing = true;
    log.set(line("old") + line("new"));
    await vi.advanceTimersByTimeAsync(100);
    isFailing = false;
    await vi.advanceTimersByTimeAsync(300);
    stop();
    expect(readings).toEqual([[entry("new")]]);
  });

  test("reports no line twice after its folder could not be read", async () => {
    const log = fakeLog(line("old"));
    const readings: UsageEntry[][] = [];
    let isFailing = false;
    function refuse(): Promise<never> {
      const denied = Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" });
      return Promise.reject(denied);
    }
    const stop = watchUsage("/c/usage.jsonl", {
      intervalMs: 100,
      files: {
        size: (path) => (isFailing ? refuse() : log.files.size(path)),
        readBytes: (path) => (isFailing ? refuse() : log.files.readBytes(path)),
      },
      onEntries: (entries) => readings.push([...entries]),
    });
    await vi.advanceTimersByTimeAsync(100);
    isFailing = true;
    await vi.advanceTimersByTimeAsync(100);
    isFailing = false;
    log.set(line("old") + line("new"));
    await vi.advanceTimersByTimeAsync(300);
    stop();
    expect(readings).toEqual([[entry("new")]]);
  });

  test("reports the lines added after a trim made while the reads failed", async () => {
    const log = fakeLog(line("old"));
    const seen: (readonly UsageEntry[])[] = [];
    let isFailing = false;
    const stop = watchUsage("/c/usage.jsonl", {
      intervalMs: 100,
      files: {
        size: log.files.size,
        readBytes: (path) => (isFailing ? refuse() : log.files.readBytes(path)),
      },
      onEntries: (entries) => seen.push(entries),
    });
    await vi.advanceTimersByTimeAsync(0);
    isFailing = true;
    log.set(line("n1"));
    await vi.advanceTimersByTimeAsync(100);
    isFailing = false;
    await vi.advanceTimersByTimeAsync(100);
    log.set(line("n1") + line("n2"));
    await vi.advanceTimersByTimeAsync(100);
    stop();
    expect(seen).toEqual([[entry("n1")], [entry("n2")]]);
  });

  test("reports a trimmed log of the old size, which the size check would skip, after its folder could not be read", async () => {
    const log = fakeLog(line("aaaa"));
    const seen: (readonly UsageEntry[])[] = [];
    let isFailing = false;
    const stop = watchUsage("/c/usage.jsonl", {
      intervalMs: 100,
      files: {
        size: (path) => (isFailing ? refuse() : log.files.size(path)),
        readBytes: (path) => (isFailing ? refuse() : log.files.readBytes(path)),
      },
      onEntries: (entries) => seen.push(entries),
    });
    await vi.advanceTimersByTimeAsync(0);
    isFailing = true;
    log.set(line("bbbb"));
    await vi.advanceTimersByTimeAsync(100);
    isFailing = false;
    await vi.advanceTimersByTimeAsync(100);
    stop();
    expect(seen).toEqual([[entry("bbbb")]]);
  });

  test("reports only the lines written after the start when the log was unreadable at the start", async () => {
    const log = fakeLog(undefined);
    const seen: (readonly UsageEntry[])[] = [];
    let isFailing = true;
    const stop = watchUsage("/c/usage.jsonl", {
      intervalMs: 100,
      files: {
        size: (path) => (isFailing ? refuse() : log.files.size(path)),
        readBytes: (path) => (isFailing ? refuse() : log.files.readBytes(path)),
      },
      onEntries: (entries) => seen.push(entries),
    });
    await vi.advanceTimersByTimeAsync(100);
    isFailing = false;
    log.set(line("early", { at: "2026-12-11T08:00:00.000Z" }) + line("late"));
    await vi.advanceTimersByTimeAsync(100);
    stop();
    expect(seen).toEqual([[entry("late")]]);
  });

  test("reports only the lines written after the start when the log was missing at the start and unreadable after", async () => {
    const log = fakeLog(undefined);
    const seen: (readonly UsageEntry[])[] = [];
    let isFailing = false;
    const stop = watchUsage("/c/usage.jsonl", {
      intervalMs: 100,
      files: {
        size: (path) => (isFailing ? refuse() : log.files.size(path)),
        readBytes: (path) => (isFailing ? refuse() : log.files.readBytes(path)),
      },
      onEntries: (entries) => seen.push(entries),
    });
    await vi.advanceTimersByTimeAsync(0);
    isFailing = true;
    await vi.advanceTimersByTimeAsync(100);
    isFailing = false;
    log.set(line("early", { at: "2026-12-11T08:00:00.000Z" }) + line("late"));
    await vi.advanceTimersByTimeAsync(100);
    stop();
    expect(seen).toEqual([[entry("late")]]);
  });

  test("does not read a log whose size stays the same, missing or not", async () => {
    let reads = 0;
    const files: WatchUsageFiles = {
      size: () => Promise.reject(new Error("ENOENT")),
      readBytes: () => {
        reads += 1;
        return Promise.reject(new Error("ENOENT"));
      },
    };
    const stop = watchUsage("/c/usage.jsonl", {
      intervalMs: 100,
      files,
      onEntries: () => undefined,
    });
    await vi.advanceTimersByTimeAsync(500);
    stop();
    expect(reads).toBe(1);
  });
});
