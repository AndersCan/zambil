import { connectHooks, type ConnectOptions, disconnectHooks, reportHooks } from "./hooks-file.ts";
import { type Harness, hookNames, type WriteOutputOptions } from "@zambil/core/harness";
import { readInput, wireVersion } from "./read-input.ts";
import { isHookName } from "@zambil/core/is-hook-name";
import { right } from "@zambil/core/either";

/** The standard output that the plugin reads. It is empty when there is nothing to say. */
function writeOutput(options: WriteOutputOptions): string {
  const { context, systemMessage = "" } = options.result;
  if (context === "" && systemMessage === "") return "";
  const output: Record<string, unknown> = { v: wireVersion, context };
  if (systemMessage !== "") output.systemMessage = systemMessage;
  return JSON.stringify(output);
}

/**
 * The OpenCode harness: it reads the JSON that the plugin sends, writes the JSON that the plugin
 * reads back, and keeps zambil's hook commands in the `zambil.json` file that the plugin reads.
 */
export const opencodeHarness: Harness = {
  name: "OpenCode",
  hooks: hookNames,
  readInput,
  writeOutput,
  zambilNameOf: (hookEvent) => (isHookName(hookEvent) ? hookEvent : undefined),
  connect: (settings, options: ConnectOptions) => right(connectHooks(settings, options)),
  disconnect: disconnectHooks,
  report: reportHooks,
};
