import { type HookName, hookNames } from "@zambil/core/harness";
import { left, right } from "@zambil/core/either";
import type { Either } from "@zambil/core/either";
import { escapeHtml } from "../inline/escape-html.ts";
import { isHookName } from "@zambil/core/is-hook-name";

const hookWhens: Readonly<Record<HookName, string>> = {
  "session-start": "new, cleared, compacted or resumed session",
  prompt: "every prompt",
  "subagent-start": "every subagent",
};

/**
 * HTML of the hook checkboxes on the new-note form, one per name in `hookNames` order, each with its
 * when-text, ticked for each name in `checked`. Names and when-texts are escaped; a name listed twice is ticked once.
 */
export function renderHookChoices(checked: readonly HookName[]): string {
  const ticked = new Set(checked);
  let choices = "";
  for (const name of hookNames) {
    choices += renderHookChoice(name, { tick: ticked.has(name) ? " checked" : "" });
  }
  return `<fieldset class="hook-choices"><legend>Hooks: add the note&#39;s whole text to the agent at</legend>${choices}</fieldset>`;
}

interface RenderHookChoiceOptions {
  tick: string;
}

function renderHookChoice(name: HookName, options: RenderHookChoiceOptions): string {
  const escapedName = escapeHtml(name);
  const escapedWhen = escapeHtml(hookWhens[name]);
  return `<label><input type="checkbox" name="hooks" value="${escapedName}"${options.tick}> ${escapedName} <span class="hook-when">(${escapedWhen})</span></label>`;
}

/**
 * Reads the posted `hooks` values. An unknown value (exact, case-sensitive, untrimmed) fails with
 * `unknown hook: <value>` for the first one in posted order. Otherwise gives each hook once, in `hookNames` order.
 */
export function readHookChoices(values: readonly string[]): Either<string, HookName[]> {
  for (const value of values) {
    if (!isHookName(value)) {
      return left(`unknown hook: ${value}`);
    }
  }
  return right(hookNames.filter((name) => values.includes(name)));
}
