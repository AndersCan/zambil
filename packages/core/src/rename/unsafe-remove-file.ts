import { left, right } from "../either.ts";
import type { Either } from "../either.ts";
import { unlinkSync } from "node:fs";

/** Deletes the file at an absolute path on the real disk; the error of the system is returned as a value. */
export function unsafeRemoveFile(path: string): Either<unknown, true> {
  try {
    return right(unlinkSync(path) ?? true);
  } catch (error: unknown) {
    return left(error);
  }
}
