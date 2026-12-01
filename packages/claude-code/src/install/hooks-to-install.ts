import type { HookList } from "../hook-list/hook-list.ts";
import type { Note } from "@zambil/core/note";

/** The hook list that says which hooks can add context. */
export interface HooksToInstallOptions {
  hookList: HookList;
}

/**
 * Each hook that a note names and that can add context, in the order of the hook list. zambil connects
 * no other hook, so when no note names one, Claude Code runs no zambil hook.
 */
export function hooksToInstall(notes: Note[], options: HooksToInstallOptions): string[] {
  const named = new Set(notes.flatMap((note) => note.hooks));
  return options.hookList.contextHooks.filter((hook) => named.has(hook));
}
