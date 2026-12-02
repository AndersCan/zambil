const wordStart = /(?<=[a-z])(?=[A-Z])/g;

/** The reason in the tag of a note that a hook adds: `prompt`, or the hook name such as `session-start`. */
export function hookReason(hookEventName: string): string {
  if (hookEventName === "UserPromptSubmit") return "prompt";
  return hookEventName.replaceAll(wordStart, "-").toLowerCase();
}
