import type { FileText, RenameFiles } from "./apply-rename.ts";
import { left, right } from "../either.ts";
import type { Either } from "../either.ts";

/** The calls that fail, each written `<create|replace|remove> <path>` (every time) or `<create|replace|remove> <path> #<n>` (only its n-th time). */
export interface MemoryRenameFilesOptions {
  failing?: readonly string[];
}

/** A fake of the rename's writes for tests: the files by path, every call made, and the writes. */
export interface MemoryRenameFiles {
  contents: Map<string, string>;
  calls: string[];
  files: RenameFiles;
}

/**
 * Keeps the files in a map, starting from `initial`. Each call is recorded as `<create|replace|remove> <path>`.
 * A call listed in `failing`, or listed with `#<n>` when it is that call's n-th time, fails with `<create|replace|remove> failed` and changes nothing; a `create` of a
 * path that is there fails with `already exists`, and a `remove` of one that is not with `no such file`.
 */
export function memoryRenameFiles(
  initial: Record<string, string>,
  options: MemoryRenameFilesOptions = {},
): MemoryRenameFiles {
  const contents = new Map(Object.entries(initial));
  const calls: string[] = [];
  const failing = new Set(options.failing ?? []);

  function attempt(call: string): Either<string, void> {
    calls.push(call);
    const count = calls.filter((made) => made === call).length;
    const fails = failing.has(call) || failing.has(`${call} #${count}`);
    if (fails) return left(`${call.split(" ")[0]} failed`);
    return right(undefined);
  }

  function create(file: FileText): Either<string, void> {
    const tried = attempt(`create ${file.path}`);
    if (!tried.ok) return tried;
    if (contents.has(file.path)) return left("already exists");
    contents.set(file.path, file.text);
    return right(undefined);
  }

  function replace(file: FileText): Either<string, void> {
    const tried = attempt(`replace ${file.path}`);
    if (!tried.ok) return tried;
    contents.set(file.path, file.text);
    return right(undefined);
  }

  function remove(path: string): Either<string, void> {
    const tried = attempt(`remove ${path}`);
    if (!tried.ok) return tried;
    if (!contents.delete(path)) return left("no such file");
    return right(undefined);
  }

  return { contents, calls, files: { create, replace, remove } };
}
