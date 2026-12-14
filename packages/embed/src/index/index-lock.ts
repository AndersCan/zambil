import { left, wrap } from "@zambil/core/either";
import { mkdir, open, rm, stat } from "node:fs/promises";
import { dirname } from "node:path";
import type { Either } from "@zambil/core/either";
import { isNever } from "@zambil/core/is-never";
import { setTimeout as sleep } from "node:timers/promises";

/** How long a writer waits for another writer, and how often it tries again. */
const waitMs = 10_000;
const retryMs = 25;

/**
 * A lock this old, or this far in the future after a change of the clock, was left by a process that stopped. Reading and writing an index takes well under a
 * second, and the wait is longer, so a waiting writer removes such a lock in time.
 */
const staleMs = 5000;

/** `taken`: this process holds the lock. `busy`: another process holds it. `failed`: the lock file cannot be made. */
type LockAttempt = { kind: "taken" } | { kind: "busy" } | { kind: "failed"; reason: string };

/** The disk that the lock uses. `createExclusive` fails with code `EEXIST` when the file is already there. */
export interface LockDisk {
  createExclusive(path: string): Promise<void>;
  mtimeMs(path: string): Promise<number>;
  remove(path: string): Promise<void>;
  makeFolder(path: string): Promise<void>;
}

const unsafeDiskLock: LockDisk = {
  createExclusive: (path) => open(path, "wx").then((handle) => handle.close()),
  mtimeMs: (path) => stat(path).then((stats) => stats.mtimeMs),
  remove: (path) => rm(path, { force: true }),
  makeFolder: (path) => mkdir(path, { recursive: true }).then(() => undefined),
};

/** The work to do while this process holds the lock, and the disk that holds the lock file. */
export interface WithIndexLockOptions<Result> {
  action: () => Promise<Either<string, Result>>;
  disk?: LockDisk | undefined;
}

function errorCode(error: unknown): unknown {
  return error instanceof Error && "code" in error ? error.code : undefined;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function takeLock(path: string, disk: LockDisk): Promise<LockAttempt> {
  const created = await wrap(disk.createExclusive(path));
  if (created.ok) return { kind: "taken" };
  const isBusy = errorCode(created.error) === "EEXIST";
  const code = errorCode(created.error);
  const reason = typeof code === "string" ? code : describe(created.error);
  return isBusy ? { kind: "busy" } : { kind: "failed", reason };
}

async function removeIfStale(path: string, disk: LockDisk): Promise<void> {
  const mtime = await wrap(disk.mtimeMs(path));
  const age = mtime.ok ? Math.abs(Date.now() - mtime.value) : 0;
  const isStale = age > staleMs;
  if (isStale) await wrap(disk.remove(path));
}

/**
 * Runs the action while this process holds the lock file next to the index, so that two writers
 * never read and write the index at the same time. It waits up to 10 seconds for another writer, and
 * removes a lock that a stopped process left behind. It releases the lock also when the action fails.
 */
export async function withIndexLock<Result>(
  indexPath: string,
  options: WithIndexLockOptions<Result>,
): Promise<Either<string, Result>> {
  const lockPath = `${indexPath}.lock`;
  const disk = options.disk ?? unsafeDiskLock;
  await wrap(disk.makeFolder(dirname(lockPath)));
  const deadline = Date.now() + waitMs;
  let attempt = await takeLock(lockPath, disk);
  while (attempt.kind === "busy" && Date.now() < deadline) {
    await removeIfStale(lockPath, disk);
    await sleep(retryMs);
    attempt = await takeLock(lockPath, disk);
  }
  switch (attempt.kind) {
    case "busy":
      return left(`another zambil holds ${lockPath}. If no other zambil runs, delete that file`);
    case "failed":
      return left(`cannot create the lock file ${lockPath}: ${attempt.reason}`);
    case "taken":
      break;
    default:
      return isNever(attempt);
  }
  const result = await wrap(Promise.resolve().then(options.action));
  await wrap(disk.remove(lockPath));
  return result.ok ? result.value : left(describe(result.error));
}
