import type { ConnectedHooks, HarnessSettings, HookName } from "@zambil/core/harness";
import { left, right } from "@zambil/core/either";
import { asRecord } from "@zambil/core/as-record";
import type { Either } from "@zambil/core/either";

const zambilCommand = /(?:^|[\s/'"])zambil['"]?\s+hook(?:\s|$)/;

/** Whether a command line runs `zambil hook`, by any path. The user's own commands never match. */
function isZambilCommand(command: string): boolean {
  return zambilCommand.test(command);
}

/** The hooks in the settings, checked to be an object whose values are lists of command lines. */
export function reportHooks(settings: HarnessSettings): Either<string, ConnectedHooks> {
  if (settings.hooks === undefined) return right({});
  const hooks = asRecord(settings.hooks);
  if (hooks === undefined) return left("its `hooks` value is not an object");
  const connected: ConnectedHooks = {};
  for (const [name, commands] of Object.entries(hooks)) {
    if (!Array.isArray(commands) || !commands.every((command) => typeof command === "string")) {
      return left(`its \`hooks.${name}\` value is not a list of commands`);
    }
    connected[name] = commands;
  }
  return right(connected);
}

/** The hooks to connect, and the command line that runs at each of them. */
export interface ConnectOptions {
  hooks: readonly HookName[];
  command: string;
}

/** The settings with `command` at each named hook. Older zambil commands are replaced, and the user's own commands and other settings stay. */
export function connectHooks(settings: HarnessSettings, options: ConnectOptions): HarnessSettings {
  const hooks: HarnessSettings = { ...asRecord(settings.hooks) };
  for (const [name, commands] of Object.entries(hooks)) {
    if (!Array.isArray(commands)) continue;
    const others = commands.filter(
      (command) => !(typeof command === "string" && isZambilCommand(command)),
    );
    if (others.length > 0) hooks[name] = others;
    else delete hooks[name];
  }
  for (const name of options.hooks) {
    const current = hooks[name];
    hooks[name] = [...(Array.isArray(current) ? current : []), options.command];
  }
  return { ...settings, hooks };
}

/** The settings without the command lines that run `zambil hook`. Every other setting stays. */
export function disconnectHooks(settings: HarnessSettings): Either<string, HarnessSettings> {
  const found = reportHooks(settings);
  if (!found.ok) return found;
  const kept: ConnectedHooks = {};
  for (const [name, commands] of Object.entries(found.value)) {
    const others = commands.filter((command) => !isZambilCommand(command));
    if (others.length > 0) kept[name] = others;
  }
  return right({ ...settings, hooks: kept });
}
