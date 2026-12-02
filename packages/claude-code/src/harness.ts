import {
  type ConnectedHooks,
  type Harness,
  type HarnessSettings,
  type HookName,
  hookNames,
  type WriteOutputOptions,
} from "@zambil/core/harness";
import { eventOf, nameOf } from "./hook-names/hook-names.ts";
import { formatHookOutput, formatSystemMessage } from "./format-hook-output.ts";
import { installHooks, listZambilHooks, uninstallHooks } from "./install/settings-hooks.ts";
import { left, right } from "@zambil/core/either";
import { parseHookInput } from "./hook-input/parse-hook-input.ts";
/** The standard output of one Claude Code hook. It is empty when there is nothing to say. */
function writeOutput(options: WriteOutputOptions): string {
  const { context, systemMessage } = options.result;
  if (context === "") {
    return systemMessage === undefined ? "" : formatSystemMessage(systemMessage);
  }
  const hookEventName = eventOf(options.input.hook);
  const output = systemMessage === undefined ? { hookEventName } : { hookEventName, systemMessage };
  return formatHookOutput(context, output);
}

interface ConnectOptions {
  hooks: readonly HookName[];
  command: string;
}

/**
 * The Claude Code harness: it reads the hook JSON, writes the output that the hooks reference requires,
 * and connects `zambil hook` to the Claude Code hook events in the user settings.
 */
export const claudeCodeHarness: Harness = {
  name: "Claude Code",
  hooks: hookNames,
  readInput: parseHookInput,
  writeOutput,
  zambilNameOf: nameOf,
  connect: (settings: HarnessSettings, options: ConnectOptions) => {
    const hookEvents = options.hooks.map((name) => eventOf(name));
    return installHooks(settings, { command: options.command, hookNames: hookEvents });
  },
  disconnect: uninstallHooks,
  report: (settings: HarnessSettings) => {
    const found = listZambilHooks(settings);
    if (!found.ok) return left(found.error);
    const connected: ConnectedHooks = {};
    for (const [event, commands] of Object.entries(found.value)) {
      const name = nameOf(event);
      if (name !== undefined) connected[name] = commands;
    }
    return right(connected);
  },
};
