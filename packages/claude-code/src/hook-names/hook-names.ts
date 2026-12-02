import { type HookName, hookNames } from "@zambil/core/harness";
/** The Claude Code hook event that each zambil hook name connects. */
export const hookEvents: Record<HookName, string> = {
  "session-start": "SessionStart",
  prompt: "UserPromptSubmit",
  "subagent-start": "SubagentStart",
};

/** The Claude Code hook event of a zambil hook name. */
export function eventOf(name: HookName): string {
  return hookEvents[name];
}

/** The zambil hook name of a Claude Code hook event, or `undefined` when zambil does not connect that event. */
export function nameOf(hookEvent: string): HookName | undefined {
  return hookNames.find((name) => hookEvents[name] === hookEvent);
}
