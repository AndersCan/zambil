import { appendUsage, unsafeDiskFiles } from "./usage-log.ts";
import { describe, expect, test } from "vite-plus/test";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { formatUsageLines } from "@zambil/core/usage-entry";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { UsageEntry } from "@zambil/core/usage-entry";

const old: UsageEntry = { at: "2026-12-11T09:00:00.000Z", repo: "/r", note: "old", reason: "load" };
const fresh: UsageEntry = {
  at: "2026-12-11T10:00:00.000Z",
  repo: "/r",
  note: "fresh",
  reason: "load",
};

describe("appendUsage on the real disk", () => {
  test("appends to a log under the limit without reading it", async () => {
    const folder = await mkdtemp(join(tmpdir(), "zambil-append-"));
    const path = join(folder, "usage.jsonl");
    await writeFile(path, formatUsageLines([old]));
    let reads = 0;
    const files = {
      ...unsafeDiskFiles,
      read: (file: string) => {
        reads += 1;
        return unsafeDiskFiles.read(file);
      },
    };
    const appended = await appendUsage(path, { entries: [fresh], files });
    expect({ appended, reads, text: await readFile(path, "utf8") }).toEqual({
      appended: { ok: true, value: undefined },
      reads: 0,
      text: formatUsageLines([old, fresh]),
    });
  });
});
