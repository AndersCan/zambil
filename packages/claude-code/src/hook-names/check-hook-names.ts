import { eventOf, hookEvents, nameOf } from "./hook-names.ts";
import type { Note } from "@zambil/core/note";
import type { NoteProblem } from "@zambil/core/note-problem";

/** The zambil hook names, for a message. */
const knownNames = Object.keys(hookEvents).join(", ");

function hookMessage(hook: string): string | undefined {
  if (eventOf(hook) !== undefined) return undefined;
  const zambilName = nameOf(hook);
  if (zambilName !== undefined) {
    return `\`hooks\` names "${hook}", the Claude Code name. Write "${zambilName}"`;
  }
  return `\`hooks\` names "${hook}", but zambil has no such hook. Its hooks are ${knownNames}`;
}

/**
 * An error for each hook name that is not one of zambil's hooks. A Claude Code name gets the zambil name
 * in its message. Names compare exactly.
 */
export function checkHookNames(notes: Note[]): NoteProblem[] {
  const problems: NoteProblem[] = [];
  for (const note of notes) {
    for (const hook of note.hooks) {
      const message = hookMessage(hook);
      if (message !== undefined) problems.push({ severity: "error", path: note.path, message });
    }
  }
  return problems;
}
