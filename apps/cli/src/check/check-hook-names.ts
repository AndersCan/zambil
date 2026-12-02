import { type Harness, hookNames } from "@zambil/core/harness";
import { isHookName } from "@zambil/core/is-hook-name";
import type { Note } from "@zambil/core/note";
import type { NoteProblem } from "@zambil/core/note-problem";
/** The message for a name that zambil does not know, or `undefined` for one it does know. */
function unknownMessage(hook: string, harness: Harness): string | undefined {
  if (isHookName(hook)) return undefined;
  const zambilName = harness.zambilNameOf(hook);
  if (zambilName !== undefined) {
    return `\`hooks\` names "${hook}", the ${harness.name} name. Write "${zambilName}"`;
  }
  const known = hookNames.join(", ");
  return `\`hooks\` names "${hook}", but zambil has no such hook. Its hooks are ${known}`;
}

/** The warning for a zambil hook that this harness does not connect: the note reaches no agent there. */
function unsupportedMessage(hook: string, harness: Harness): string {
  return `\`hooks\` names "${hook}", but ${harness.name} does not connect that hook, so the note does not reach the agent there`;
}

/**
 * An error for each hook name that is not one of zambil's hooks, and a warning for each zambil hook
 * that the harness does not connect. A name of the harness's own hook events gets the zambil name in
 * its message. Names compare exactly.
 */
export function checkHookNames(notes: Note[], harness: Harness): NoteProblem[] {
  const problems: NoteProblem[] = [];
  for (const note of notes) {
    for (const hook of note.hooks) {
      const error = unknownMessage(hook, harness);
      if (error !== undefined) {
        problems.push({ severity: "error", path: note.path, message: error });
      } else if (!harness.hooks.some((name) => name === hook)) {
        const message = unsupportedMessage(hook, harness);
        problems.push({ severity: "warning", path: note.path, message });
      }
    }
  }
  return problems;
}
