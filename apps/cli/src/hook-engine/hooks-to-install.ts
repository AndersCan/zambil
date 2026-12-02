import type { Harness, HookName } from "@zambil/core/harness";
import type { Note } from "@zambil/core/note";
/**
 * The zambil hooks that install connects: `prompt`, which finds the notes that match a prompt and is
 * silent without a match, and each other hook that a note names, in the order of the harness. A name
 * that zambil does not know, or that the harness does not connect, connects nothing.
 */
export function hooksToInstall(notes: Note[], harness: Harness): HookName[] {
  const named = new Set<string>(["prompt"]);
  for (const note of notes) {
    for (const hook of note.hooks) named.add(hook);
  }
  return harness.hooks.filter((hook) => named.has(hook));
}
