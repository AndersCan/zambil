import type { HookList } from "../hook-list/hook-list.ts";
import type { Note } from "@zambil/core/note";

/** The hook list that says which hooks can add context. */
export interface HooksToInstallOptions {
  hookList: HookList;
}

/**
 * `UserPromptSubmit`, which finds the notes that match a prompt and is silent without a match, and each
 * other hook that a note names and that can add context, in the order of the hook list. zambil connects
 * no other hook.
 */
export function hooksToInstall(notes: Note[], options: HooksToInstallOptions): string[] {
  const named = new Set(notes.flatMap((note) => note.hooks));
  named.add("UserPromptSubmit");
  return options.hookList.contextHooks.filter((hook) => named.has(hook));
}
