import { lstatSync } from "node:fs";
import type { Stats } from "node:fs";
import type { FolderState } from "../repo/repo-file-access.ts";

function stateOf(stats: Stats | undefined): FolderState {
  if (stats === undefined) return "missing";
  if (stats.isSymbolicLink()) return "link";
  return stats.isDirectory() ? "folder" : "other";
}

/** What is at the absolute path, without following a link. An unreadable path is `other`. */
export function unsafeFolderState(path: string): FolderState {
  try {
    return stateOf(lstatSync(path, { throwIfNoEntry: false }));
  } catch {
    return "other";
  }
}
