import { connectHooks, type ConnectOptions, disconnectHooks, reportHooks } from "./hooks-file.ts";
import { type Harness, hookNames, type WriteOutputOptions } from "@zambil/core/harness";
import { isZambilPlugin, opencodePlugin } from "./plugin.ts";
import { readInput, wireVersion } from "./read-input.ts";
import { configFolder } from "./config-folder.ts";
import type { HarnessEnvironment } from "@zambil/core/harness";
import { isHookName } from "@zambil/core/is-hook-name";
import { join } from "node:path";
import { right } from "@zambil/core/either";

/** zambil's own settings file, `zambil.json`, which the plugin reads. */
function settingsPath(environment: HarnessEnvironment): string {
  return join(configFolder(environment), "zambil.json");
}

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
  id: "opencode",
  name: "OpenCode",
  settingsPath,
  ownsSettingsFile: true,
  files: (environment) => [
    {
      noun: "plugin",
      path: join(configFolder(environment), "plugins", "zambil.ts"),
      text: opencodePlugin({ settingsPath: settingsPath(environment) }),
      isZambils: isZambilPlugin,
    },
  ],
  oldFiles: () => [],
  showsMessage: false,
  startsAtFirstPrompt: true,
  hooks: hookNames,
  readInput,
  writeOutput,
  zambilNameOf: (hookEvent) => (isHookName(hookEvent) ? hookEvent : undefined),
  connect: (settings, options: ConnectOptions) => right(connectHooks(settings, options)),
  disconnect: disconnectHooks,
  report: reportHooks,
};
