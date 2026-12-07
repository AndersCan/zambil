import { type Dirent, type FSWatcher, lstatSync, readdirSync, watch } from "node:fs";
import { join, sep } from "node:path";

/** What to call after a burst of changes, how long a burst waits for quiet, and where to report a failure. */
export interface WatchNotesOptions {
  onChange: () => void;
  delayMs: number;
  warn: (message: string) => void;
}

const ignoredFolderNames = new Set([".git", ".obsidian"]);

interface HandleEventOptions {
  entryName: string;
}

/**
 * Watches `root` and every folder in it, folders made, moved in or made again later included, and
 * calls `onChange` once, `delayMs` after the last change to a `.md` file, or to a folder holding one, in a burst. Changes under `.git` and `.obsidian` do
 * not count. A watch that fails, at start or later, goes to `warn` and never throws. Returns a function
 * that stops everything and drops a pending call.
 */
export function watchNotes(root: string, settings: WatchNotesOptions): () => void {
  const watchers = new Map<string, FSWatcher>();
  let pendingTimer: ReturnType<typeof setTimeout> | undefined;
  let isStopped = false;

  function scheduleChange(): void {
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => {
      pendingTimer = undefined;
      settings.onChange();
    }, settings.delayMs);
  }

  function closeWatcher(folder: string): void {
    watchers.get(folder)?.close();
    watchers.delete(folder);
  }

  /** Closes the watchers of `folder` and of every folder below it. */
  function closeFolderTree(folder: string): void {
    for (const watchedFolder of [...watchers.keys()]) {
      if (watchedFolder === folder || watchedFolder.startsWith(folder + sep)) {
        closeWatcher(watchedFolder);
      }
    }
  }

  function handleEvent(folder: string, options: HandleEventOptions): void {
    const { entryName } = options;
    if (ignoredFolderNames.has(entryName)) {
      return;
    }
    const entryPath = join(folder, entryName);
    if (isDirectory(entryPath)) {
      closeFolderTree(entryPath);
      if (watchFolderTree(entryPath)) {
        scheduleChange();
      }
      return;
    }
    if (watchers.has(entryPath)) {
      closeFolderTree(entryPath);
      scheduleChange();
      return;
    }
    const isNoteFile = entryName.endsWith(".md");
    if (isNoteFile) {
      scheduleChange();
    }
  }

  function watchFolder(folder: string): void {
    if (watchers.has(folder)) {
      return;
    }
    try {
      const watcher = watch(folder, (_eventType, entryName) => {
        if (entryName) {
          handleEvent(folder, { entryName });
        }
      });
      watcher.on("error", (error: unknown) => {
        settings.warn(describeFailure(error));
        closeWatcher(folder);
      });
      watchers.set(folder, watcher);
    } catch (error: unknown) {
      settings.warn(describeFailure(error));
    }
  }

  /** Watches `folder` and the folders below it; tells whether any of them holds a `.md` file. */
  function watchFolderTree(folder: string): boolean {
    if (isStopped) {
      return false;
    }
    let entries: Dirent[];
    try {
      entries = readdirSync(folder, { withFileTypes: true });
    } catch (error: unknown) {
      settings.warn(describeFailure(error));
      closeWatcher(folder);
      return false;
    }
    watchFolder(folder);
    let holdsNote = false;
    for (const entry of entries) {
      if (entry.isDirectory() && !ignoredFolderNames.has(entry.name)) {
        holdsNote = watchFolderTree(join(folder, entry.name)) || holdsNote;
      } else if (entry.isFile() && entry.name.endsWith(".md")) {
        holdsNote = true;
      }
    }
    return holdsNote;
  }

  watchFolderTree(root);

  return function stopWatching(): void {
    isStopped = true;
    clearTimeout(pendingTimer);
    pendingTimer = undefined;
    for (const folder of [...watchers.keys()]) {
      closeWatcher(folder);
    }
  };
}

function isDirectory(entryPath: string): boolean {
  try {
    return lstatSync(entryPath).isDirectory();
  } catch {
    return false;
  }
}

function describeFailure(error: unknown): string {
  return String(error);
}
