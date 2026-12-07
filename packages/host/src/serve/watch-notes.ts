import { watch } from "node:fs";

/** What to call after a burst of changes, and how long a burst waits for quiet. */
export interface WatchNotesOptions {
  onChange: () => void;
  delayMs: number;
}

/**
 * Watches `root` and every folder in it, folders made later included, and calls `onChange` once,
 * `delayMs` after the last change to a `.md` file in a burst. Changes under `.git` and `.obsidian` do
 * not count. Returns a function that stops watching and drops a pending call.
 */
export function watchNotes(root: string, options: WatchNotesOptions): () => void {
  let pendingTimer: ReturnType<typeof setTimeout> | undefined;
  const watcher = watch(root, { recursive: true }, (_eventType, changedPath) => {
    if (changedPath === null || !isNoteChange(changedPath)) {
      return;
    }
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => options.onChange(), options.delayMs);
  });
  return () => {
    clearTimeout(pendingTimer);
    watcher.close();
  };
}

function isNoteChange(changedPath: string): boolean {
  if (!changedPath.endsWith(".md")) {
    return false;
  }
  const folderNames = changedPath.split(/[\\/]/);
  return !folderNames.some((folderName) => folderName === ".git" || folderName === ".obsidian");
}
