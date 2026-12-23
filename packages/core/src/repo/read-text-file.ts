import { left, right } from "../either.ts";
import type { Either } from "../either.ts";
import { isUtf8 } from "node:buffer";
import { readFileSync } from "node:fs";

function unsafeReadFileSync(path: string): string {
  return readFileSync(path, "utf8");
}

/**
 * Reads a UTF-8 file. It reads synchronously on purpose: the CLI runs on every prompt, and a thousand
 * small notes read about seven times faster this way than with parallel promises.
 */
export function readTextFile(path: string): Either<unknown, string> {
  try {
    return right(unsafeReadFileSync(path));
  } catch (error: unknown) {
    return left(error);
  }
}

function unsafeReadBytes(path: string): Buffer {
  return readFileSync(path);
}

/** How to read the bytes of a file. Defaults to the disk. */
interface ReadBytesOptions {
  readBytes?: (path: string) => Buffer;
}

/** Whether the bytes of a file are valid UTF-8. False when it cannot be read. */
export function isUtf8TextFile(path: string, options: ReadBytesOptions = {}): boolean {
  const readBytes = options.readBytes ?? unsafeReadBytes;
  try {
    return isUtf8(readBytes(path));
  } catch {
    return false;
  }
}
