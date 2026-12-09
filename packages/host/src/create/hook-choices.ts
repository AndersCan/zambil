import { type HookName, hookNames } from "@zambil/core/harness";
import { left, right } from "@zambil/core/either";
import type { Either } from "@zambil/core/either";
import { escapeHtml } from "../inline/escape-html.ts";
import { isHookName } from "@zambil/core/is-hook-name";

/**
 * HTML of the hook checkboxes on the new-note form, one per hook name in `hookNames` order, ticked for each
 * name in `checked`. Names are escaped; a name listed twice is ticked once.
 */
export function renderHookChoices(checked: readonly HookName[]): string {
  const ticked = new Set(checked);
  const labels = hookNames.map((name) =>
    renderHookChoice(name, { tick: ticked.has(name) ? " checked" : "" }),
  );
  const legend = "<legend>Hooks: add the note&#39;s text at each</legend>";
  const checkboxLabels = labels.join("");
  return `<fieldset class="hook-choices">${legend}${checkboxLabels}</fieldset>`;
}

interface RenderHookChoiceOptions {
  tick: string;
}

function renderHookChoice(name: HookName, options: RenderHookChoiceOptions): string {
  const escaped = escapeHtml(name);
  return `<label><input type="checkbox" name="hooks" value="${escaped}"${options.tick}> ${escaped}</label>`;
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
