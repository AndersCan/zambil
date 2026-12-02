import { eventOf, hookEvents } from "../hook-names/hook-names.ts";
import type { Note } from "@zambil/core/note";

/**
 * The Claude Code hooks that install connects: `UserPromptSubmit`, which finds the notes that match a
 * prompt and is silent without a match, and each other zambil hook that a note names, in the order of
 * `hookEvents`. A name that zambil does not know connects nothing.
 */
export function hooksToInstall(notes: Note[]): string[] {
  const named = new Set<string>(["prompt"]);
  for (const note of notes) {
    for (const hook of note.hooks) named.add(hook);
  }
  const events: string[] = [];
  for (const name of Object.keys(hookEvents)) {
    const event = eventOf(name);
    if (named.has(name) && event !== undefined) events.push(event);
  }
  return events;
}
