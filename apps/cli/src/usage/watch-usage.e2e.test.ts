import { appendUsage, usageLogMaxBytes } from "./usage-log.ts";
import { describe, expect, test } from "vite-plus/test";
import { mkdtemp, stat, writeFile } from "node:fs/promises";
import { formatUsageLines } from "@zambil/core/usage-entry";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { UsageEntry } from "@zambil/core/usage-entry";
import { usageWatchMs } from "./host-usage.ts";
import { unsafeWatchFiles, watchUsage } from "./watch-usage.ts";

const old: UsageEntry = { at: "2026-12-11T09:00:00.000Z", repo: "/r", note: "old", reason: "load" };
const fresh: UsageEntry = {
  at: "2026-12-11T10:00:00.000Z",
  repo: "/r",
  note: "fresh",
  reason: "load",
};

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** How often the watch looks. */
interface TrimRoundOptions {
  intervalMs: number;
}

/** What a watch reported while one append pushed a full log past its limit and trimmed it. */
interface TrimRound {
  isTrimmed: boolean;
  seen: UsageEntry[];
}

async function trimRound(name: string, options: TrimRoundOptions): Promise<TrimRound> {
  const folder = await mkdtemp(join(tmpdir(), `zambil-${name}-`));
  const path = join(folder, "usage.jsonl");
  const oldLine = formatUsageLines([old]);
  await writeFile(path, oldLine.repeat(Math.floor(usageLogMaxBytes / Buffer.byteLength(oldLine))));
  const seen: UsageEntry[] = [];
  const stop = watchUsage(path, {
    intervalMs: options.intervalMs,
    onEntries: (entries) => seen.push(...entries),
  });
  await wait(50);
  const appended = await appendUsage(path, { entries: [fresh] });
  const isTrimmed = appended.ok && (await stat(path)).size < usageLogMaxBytes;
  await wait(options.intervalMs * 2 + 100);
  stop();
  return { isTrimmed, seen };
}

describe("watchUsage on the real disk while an append trims the log", () => {
  test("reports the entry whose append made the log trim itself, at the host's interval", async () => {
    expect(await trimRound("watch", { intervalMs: usageWatchMs })).toEqual({
      isTrimmed: true,
      seen: [fresh],
    });
  });

  test("never reports again the old lines that the trim kept, even when it looks all the time", async () => {
    const rounds = await Promise.all(
      Array.from({ length: 10 }, (_, round) => trimRound(`trim-${round}`, { intervalMs: 1 })),
    );
    expect(rounds).toEqual(Array.from({ length: 10 }, () => ({ isTrimmed: true, seen: [fresh] })));
  });

  test("does not read a log that stays the same size", async () => {
    const folder = await mkdtemp(join(tmpdir(), "zambil-reads-"));
    const path = join(folder, "usage.jsonl");
    await writeFile(path, formatUsageLines([old]));
    let reads = 0;
    const watchFiles = {
      ...unsafeWatchFiles,
      readBytes: (file: string) => {
        reads += 1;
        return unsafeWatchFiles.readBytes(file);
      },
    };
    const stop = watchUsage(path, { intervalMs: 5, files: watchFiles, onEntries: () => undefined });
    await wait(60);
    stop();
    expect(reads).toBe(1);
  });
});
