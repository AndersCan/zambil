/**
 * zambil's own hook names, as a note writes them in `hooks`, and the Claude Code hook that each one
 * connects. `prompt` is always connected, so a note needs no name for it.
 */
export const hookEvents: Readonly<Record<string, string>> = {
  "session-start": "SessionStart",
  prompt: "UserPromptSubmit",
  "subagent-start": "SubagentStart",
};

/** The Claude Code hook that a zambil hook name connects, or `undefined` for any other name. */
export function eventOf(name: string): string | undefined {
  return Object.hasOwn(hookEvents, name) ? hookEvents[name] : undefined;
}

/** The zambil hook name of a Claude Code hook, or `undefined` when zambil does not answer that hook. */
export function nameOf(hookEventName: string): string | undefined {
  return Object.keys(hookEvents).find((name) => hookEvents[name] === hookEventName);
}
