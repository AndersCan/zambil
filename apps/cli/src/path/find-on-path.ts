import { accessSync, constants, statSync } from "node:fs";
import { isAbsolute, join } from "node:path";

/** The real checks: a file on the disk, and a file the user can run. */
export interface ExecutableChecks {
  isFile: (path: string) => boolean;
  canRun: (path: string) => boolean;
}

/** The folders of `PATH`, in order, and the check that a path is a file the user can run. */
export interface FindOnPathOptions {
  searchPath: string[];
  isExecutable?: (path: string) => boolean;
}

export function unsafeIsFile(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false })?.isFile() === true;
}

export function unsafeCanRun(path: string): boolean {
  try {
    return accessSync(path, constants.X_OK) === undefined;
  } catch {
    return false;
  }
}

/** Whether the path is a file that the user can run, on the real disk unless a check is given. */
export function isExecutableFile(
  path: string,
  checks: ExecutableChecks = { isFile: unsafeIsFile, canRun: unsafeCanRun },
): boolean {
  return checks.isFile(path) && checks.canRun(path);
}

/** The full path of the first program with this name in `PATH`, the same one that a shell runs. */
export function findOnPath(name: string, options: FindOnPathOptions): string | undefined {
  const isExecutable = options.isExecutable ?? ((path: string) => isExecutableFile(path));
  for (const folder of options.searchPath) {
    const path = join(folder, name);
    if (isAbsolute(folder) && isExecutable(path)) return path;
  }
  return undefined;
}
