import { describe, expect, test } from "vite-plus/test";
import { left, right } from "@zambil/core/either";
import type { LockDisk } from "./index-lock.ts";
import { withIndexLock } from "./index-lock.ts";

function errorWithCode(code: string): Error {
  return Object.assign(new Error(code), { code });
}

/** The lock options with a disk that cannot make the lock file, for this error. */
function failWith(error: Error) {
  return {
    ...done,
    disk: { ...fakeLockDisk(new Map()), createExclusive: () => Promise.reject(error) },
  };
}

/** A lock disk over a map from path to modification time. */
function fakeLockDisk(mtimes: Map<string, number>): LockDisk {
  return {
    createExclusive: (path) => {
      if (mtimes.has(path)) return Promise.reject(errorWithCode("EEXIST"));
      mtimes.set(path, Date.now());
      return Promise.resolve();
    },
    mtimeMs: (path) => {
      const mtime = mtimes.get(path);
      return mtime === undefined ? Promise.reject(errorWithCode("ENOENT")) : Promise.resolve(mtime);
    },
    remove: (path) => {
      mtimes.delete(path);
      return Promise.resolve();
    },
    makeFolder: () => Promise.resolve(),
  };
}

const done = { action: () => Promise.resolve(right("done")) };

describe("withIndexLock", () => {
  test("waits for a lock that another writer holds, removes one that a stopped process left, and releases it after a failure", async () => {
    const mtimes = new Map<string, number>();
    const disk = fakeLockDisk(mtimes);
    const indexPath = "/home/ada/.cache/zambil/repo.index";
    const lockPath = `${indexPath}.lock`;
    mtimes.set(lockPath, Date.now());
    setTimeout(() => mtimes.delete(lockPath), 100);
    const started = performance.now();
    const waited = await withIndexLock(indexPath, { ...done, disk });
    const waitedMs = performance.now() - started;
    mtimes.set(lockPath, Date.now() - 6000);
    const stale = await withIndexLock(indexPath, { ...done, disk });
    const failed = await withIndexLock(indexPath, {
      action: () => Promise.reject(new Error("disk full")),
      disk,
    });
    expect({
      waited,
      hasWaited: waitedMs >= 90,
      stale,
      failed,
      isReleased: mtimes.has(lockPath),
    }).toEqual({
      waited: right("done"),
      hasWaited: true,
      stale: right("done"),
      failed: left("disk full"),
      isReleased: false,
    });
  });

  test("names the error code, or the message of an error without one, when the lock file cannot be made", async () => {
    const indexPath = "/home/ada/.cache/zambil/repo.index";
    expect([
      await withIndexLock(indexPath, failWith(errorWithCode("EACCES"))),
      await withIndexLock(indexPath, failWith(new Error("read-only file system"))),
    ]).toEqual([
      left(`cannot create the lock file ${indexPath}.lock: EACCES`),
      left(`cannot create the lock file ${indexPath}.lock: read-only file system`),
    ]);
  });
});

describe("withIndexLock errors", () => {
  test("a lock whose age cannot be read is kept, and the writer waits for it to go", async () => {
    const mtimes = new Map<string, number>();
    const disk = fakeLockDisk(mtimes);
    let attempts = 0;
    const removed: string[] = [];
    const lockDisk: LockDisk = {
      ...disk,
      createExclusive: (path) => {
        attempts += 1;
        if (attempts === 1) return Promise.reject(errorWithCode("EEXIST"));
        return disk.createExclusive(path);
      },
      mtimeMs: () => Promise.reject(errorWithCode("EACCES")),
      remove: (path) => {
        removed.push(path);
        return disk.remove(path);
      },
    };
    const result = await withIndexLock("/cache/index.json", { ...done, disk: lockDisk });
    expect({ result, attempts, removed }).toEqual({
      result: right("done"),
      attempts: 2,
      removed: ["/cache/index.json.lock"],
    });
  });

  test("a lock file that cannot be made, with no error code, names the message", async () => {
    const result = await withIndexLock("/cache/index.json", {
      ...failWith(new Error("read-only file system")),
    });
    expect(result).toEqual(
      left("cannot create the lock file /cache/index.json.lock: read-only file system"),
    );
  });
});
