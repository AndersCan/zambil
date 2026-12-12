import { accessSync, constants, statSync } from "node:fs";
import { isAbsolute, join } from "node:path";

/** The folders of `PATH`, in order, and the check that a path is a file the user can run. */
export interface FindOnPathOptions {
  searchPath: string[];
  isExecutable?: (path: string) => boolean;
}

function unsafeCheckExecutable(path: string): void {
  accessSync(path, constants.X_OK);
}

/** Whether the path is a file that the user can run, on the real disk. */
export function isExecutableFile(path: string): boolean {
  if (statSync(path, { throwIfNoEntry: false })?.isFile() !== true) return false;
  try {
    unsafeCheckExecutable(path);
    return true;
  } catch {
    return false;
  }
}

/** The full path of the first program with this name in `PATH`, the same one that a shell runs. */
export function findOnPath(name: string, options: FindOnPathOptions): string | undefined {
  const isExecutable = options.isExecutable ?? isExecutableFile;
  for (const folder of options.searchPath) {
    const path = join(folder, name);
    if (isAbsolute(folder) && isExecutable(path)) return path;
  }
  return undefined;
}
