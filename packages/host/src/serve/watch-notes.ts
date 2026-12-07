import { type FSWatcher, watch } from "node:fs";

/** What to call after a burst of changes, how long a burst waits for quiet, and where to report a failure. */
export interface WatchNotesOptions {
  onChange: () => void;
  delayMs: number;
  warn: (message: string) => void;
}

/**
 * Watches `root` and every folder in it, folders made later included, and calls `onChange` once,
 * `delayMs` after the last change to a `.md` file in a burst. Changes under `.git` and `.obsidian` do
 * not count. A watch that fails, at start or later (a folder it cannot read), goes to `warn` and stops;
 * it never throws. Returns a function that stops watching and drops a pending call.
 */
export function watchNotes(root: string, options: WatchNotesOptions): () => void {
  let pendingTimer: ReturnType<typeof setTimeout> | undefined;
  let watcher: FSWatcher;
  try {
    watcher = watch(root, { recursive: true }, (_eventType, changedPath) => {
      if (changedPath === null || !isNoteChange(changedPath)) {
        return;
      }
      clearTimeout(pendingTimer);
      pendingTimer = setTimeout(() => options.onChange(), options.delayMs);
    });
  } catch (error: unknown) {
    options.warn(describeFailure(error));
    return () => {};
  }
  function stopWatching(): void {
    clearTimeout(pendingTimer);
    watcher.close();
  }
  watcher.on("error", (error: unknown) => {
    options.warn(describeFailure(error));
    stopWatching();
  });
  return stopWatching;
}

function describeFailure(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isNoteChange(changedPath: string): boolean {
  if (!changedPath.endsWith(".md")) {
    return false;
  }
  const folderNames = changedPath.split(/[\\/]/);
  return !folderNames.some((folderName) => folderName === ".git" || folderName === ".obsidian");
}
