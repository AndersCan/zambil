import { appliesInPlace } from "@zambil/core/applies-in-place";
import type { HookInput } from "@zambil/claude-code/parse-hook-input";
import { isExpired } from "@zambil/core/is-expired";
import { nameOf } from "@zambil/claude-code/hook-names";
import type { Note } from "@zambil/core/note";
import type { ProjectPlace } from "@zambil/core/project-place";

/** The hook that runs, the clock that judges expiry, and where the agent works. */
export interface SelectHookNotesOptions {
  input: HookInput;
  now: Date;
  place?: ProjectPlace;
}

/** A note reaches a hook that it names. A subagent gets the `session-start` notes only when a note names `subagent-start`. */
function namesHook(note: Note, options: SelectHookNotesOptions): boolean {
  const name = nameOf(options.input.hookEventName);
  return name !== undefined && note.hooks.includes(name);
}

/**
 * The current notes whose `hooks` name the hook that runs. A note with `projects` or `paths` matches
 * only in that place. An expired note is left out, never shown as current.
 */
export function selectHookNotes(notes: Note[], options: SelectHookNotesOptions): Note[] {
  const selected: Note[] = [];
  for (const note of notes) {
    const isMatch = namesHook(note, options);
    const applies = isMatch && appliesInPlace(note, { place: options.place });
    if (applies && !isExpired(note, { now: options.now })) selected.push(note);
  }
  return selected;
}
