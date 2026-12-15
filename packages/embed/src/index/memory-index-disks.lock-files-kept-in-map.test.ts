import { describe, expect, test } from "vite-plus/test";
import { memoryIndexDisks } from "./memory-index-disks.ts";

describe("memoryIndexDisks lock files", () => {
  test("createExclusive keeps the lock path in the files map, so a test can observe the lock file", async () => {
    const { files, lockDisk } = memoryIndexDisks();
    await lockDisk.createExclusive("/cache/index/a.index.lock");
    expect(files.has("/cache/index/a.index.lock")).toBe(true);
  });
});
