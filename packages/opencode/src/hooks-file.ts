import type { ConnectedHooks, HarnessSettings, HookName } from "@zambil/core/harness";
import { left, right } from "@zambil/core/either";
import { asRecord } from "@zambil/core/as-record";
import type { Either } from "@zambil/core/either";

/**
 * The start of a shell command that runs `zambil hook`: the program, by any path and quoting, after
 * any `NAME=value` settings, at the start of a command line or after a shell operator. Text that
 * only mentions `zambil hook` inside another command does not match.
 */
export const zambilCommandPattern =
  /(?:^|[;&|({]\s*)(?:[A-Za-z_]\w*=(?:'[^']*'|"[^"]*"|\S)*\s+)*(?:'[^']*\/|"[^"]*\/|[^\s'"]*\/)?['"]?zambil['"]?\s+hook(?:\s|$)/;

/** Whether a command line runs `zambil hook`, by any path. The user's own commands never match. */
function isZambilCommand(command: string): boolean {
  return zambilCommandPattern.test(command);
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

/** The commands with `command` in place of the first older zambil command, or at the end when there was none. Without a command, the older zambil commands are removed. The user's commands keep their order. */
interface ReplaceZambilCommandsOptions {
  command: string | undefined;
}

function replaceZambilCommands(
  commands: unknown[],
  options: ReplaceZambilCommandsOptions,
): unknown[] {
  const { command } = options;
  const result: unknown[] = [];
  let placed = false;
  for (const entry of commands) {
    if (typeof entry === "string" && isZambilCommand(entry)) {
      if (command !== undefined && !placed) result.push(command);
      placed = true;
    } else {
      result.push(entry);
    }
  }
  if (command !== undefined && !placed) result.push(command);
  return result;
}

/** The settings with `command` at each named hook. Older zambil commands are replaced, and the user's own commands and other settings stay. */
export function connectHooks(settings: HarnessSettings, options: ConnectOptions): HarnessSettings {
  const hooks: HarnessSettings = { ...asRecord(settings.hooks) };
  for (const [name, commands] of Object.entries(hooks)) {
    if (!Array.isArray(commands)) continue;
    const named = options.hooks.some((hook) => hook === name);
    const next = replaceZambilCommands(commands, {
      command: named ? options.command : undefined,
    });
    if (next.length > 0) hooks[name] = next;
    else delete hooks[name];
  }
  for (const name of options.hooks) {
    const current = hooks[name];
    if (Array.isArray(current)) continue;
    hooks[name] = [options.command];
  }
  return { ...settings, hooks };
}

/** The settings without the command lines that run `zambil hook`. Every other setting stays. */
export function disconnectHooks(settings: HarnessSettings): Either<string, HarnessSettings> {
  if (settings.hooks === undefined) return right(settings);
  const found = reportHooks(settings);
  if (!found.ok) return found;
  const kept: ConnectedHooks = {};
  for (const [name, commands] of Object.entries(found.value)) {
    const others = commands.filter((command) => !isZambilCommand(command));
    if (others.length > 0) kept[name] = others;
  }
  return right({ ...settings, hooks: kept });
}
