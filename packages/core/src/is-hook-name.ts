import { type HookName, hookNames } from "./harness.ts";
/** Whether a name in `hooks` is one of zambil's hook names. Names compare exactly. */
export function isHookName(name: string): name is HookName {
  return hookNames.some((known) => known === name);
}
