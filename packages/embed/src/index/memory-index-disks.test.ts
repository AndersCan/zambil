import { describe, expect, test } from "vite-plus/test";
import { memoryIndexDisks } from "./memory-index-disks.ts";

function bytes(...values: number[]): Uint8Array {
  return new Uint8Array(values);
}

describe("memoryIndexDisks index disk", () => {
  test("reads back the bytes that were written", async () => {
    const { indexDisk, files } = memoryIndexDisks();
    await indexDisk.writeBytes("/index/a.bin", bytes(1, 2, 3));
    expect(indexDisk.readBytes("/index/a.bin")).toEqual(bytes(1, 2, 3));
    expect(files.get("/index/a.bin")).toEqual(bytes(1, 2, 3));
  });

  test("reads a missing file as undefined", () => {
    const { indexDisk } = memoryIndexDisks();
    expect(indexDisk.readBytes("/index/missing.bin")).toBeUndefined();
  });

  test("a second write replaces the first", async () => {
    const { indexDisk } = memoryIndexDisks();
    await indexDisk.writeBytes("/index/a.bin", bytes(1));
    await indexDisk.writeBytes("/index/a.bin", bytes(9, 9));
    expect(indexDisk.readBytes("/index/a.bin")).toEqual(bytes(9, 9));
  });

  test("rename moves the bytes and leaves no source behind", async () => {
    const { indexDisk, files } = memoryIndexDisks();
    await indexDisk.writeBytes("/index/a.tmp", bytes(4, 5));
    await indexDisk.rename("/index/a.tmp", "/index/a.bin");
    expect(indexDisk.readBytes("/index/a.tmp")).toBeUndefined();
    expect(indexDisk.readBytes("/index/a.bin")).toEqual(bytes(4, 5));
    expect([...files.keys()]).toEqual(["/index/a.bin"]);
  });

  test("rename of a missing source does nothing", async () => {
    const { indexDisk, files } = memoryIndexDisks();
    await indexDisk.rename("/index/none.tmp", "/index/a.bin");
    expect(files.size).toBe(0);
  });

  test("remove deletes the file and is silent when it is missing", async () => {
    const { indexDisk, files } = memoryIndexDisks();
    await indexDisk.writeBytes("/index/a.bin", bytes(1));
    await indexDisk.remove("/index/a.bin");
    expect(files.has("/index/a.bin")).toBe(false);
    await expect(indexDisk.remove("/index/a.bin")).resolves.toBeUndefined();
  });

  test("makeFolder resolves without touching the files", async () => {
    const { indexDisk, files } = memoryIndexDisks();
    await expect(indexDisk.makeFolder("/index")).resolves.toBeUndefined();
    expect(files.size).toBe(0);
  });
});

describe("memoryIndexDisks lock disk", () => {
  test("createExclusive never reports a busy lock, so a test is never contended", async () => {
    const { lockDisk } = memoryIndexDisks();
    await expect(lockDisk.createExclusive("/index/a.lock")).resolves.toBeUndefined();
    await expect(lockDisk.createExclusive("/index/a.lock")).resolves.toBeUndefined();
  });

  test("mtimeMs reports the current time, so a lock is never stale", async () => {
    const { lockDisk } = memoryIndexDisks();
    await lockDisk.createExclusive("/index/a.lock");
    const before = Date.now();
    const mtime = await lockDisk.mtimeMs("/index/a.lock");
    expect(mtime).toBeGreaterThanOrEqual(before);
    expect(mtime).toBeLessThanOrEqual(Date.now());
  });

  test("remove and makeFolder resolve", async () => {
    const { lockDisk } = memoryIndexDisks();
    await lockDisk.createExclusive("/index/a.lock");
    await expect(lockDisk.remove("/index/a.lock")).resolves.toBeUndefined();
    await expect(lockDisk.makeFolder("/index")).resolves.toBeUndefined();
  });
});

describe("memoryIndexDisks isolation", () => {
  test("two calls give two independent stores", async () => {
    const first = memoryIndexDisks();
    const second = memoryIndexDisks();
    await first.indexDisk.writeBytes("/index/a.bin", bytes(1));
    expect(second.indexDisk.readBytes("/index/a.bin")).toBeUndefined();
  });
});
