import type { HookList } from "./hook-list.ts";
import type { Note } from "@zambil/core/note";
import type { NoteProblem } from "@zambil/core/note-problem";

/** The hook list to check the names against. */
export interface CheckHookNamesOptions {
  hookList: HookList;
}

interface HookProblemOptions extends CheckHookNamesOptions {
  hook: string;
}

function hookProblem(options: HookProblemOptions): Omit<NoteProblem, "path"> | undefined {
  const { hook, hookList } = options;
  if (hookList.contextHooks.includes(hook)) return undefined;
  if (hookList.hooks.includes(hook)) {
    const message = `\`hooks\` names "${hook}", but that Claude Code hook cannot add context, so the note never shows there`;
    return { severity: "warning", message };
  }
  const lowerCase = hook.toLowerCase();
  const sameLetters = hookList.hooks.find((known) => known.toLowerCase() === lowerCase);
  const unknown = `\`hooks\` names "${hook}", but the Claude Code hooks reference of ${hookList.readOn} has no such hook`;
  if (sameLetters === undefined) return { severity: "error", message: unknown };
  return {
    severity: "error",
    message: `${unknown}. Names compare exactly: write "${sameLetters}"`,
  };
}

/**
 * A problem for each hook name that zambil never answers: a warning for a hook that cannot add
 * context, and an error for a name that is not a Claude Code hook. The core does not know the hook
 * names, so the adapter checks them.
 */
export function checkHookNames(notes: Note[], options: CheckHookNamesOptions): NoteProblem[] {
  const problems: NoteProblem[] = [];
  for (const note of notes) {
    for (const hook of note.hooks) {
      const problem = hookProblem({ ...options, hook });
      if (problem !== undefined) problems.push({ path: note.path, ...problem });
    }
  }
  return problems;
}
