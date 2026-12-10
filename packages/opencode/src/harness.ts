import {
  connectHooks,
  type ConnectOptions,
  disconnectHooks,
  reportHooks,
} from "@zambil/core/zambil-json";
import { type Harness, type HarnessEnvironment, hookNames } from "@zambil/core/harness";
import { readPluginInput, writeWireOutput } from "@zambil/core/plugin-wire";
import { isZambilPlugin, opencodePlugin } from "./plugin.ts";
import { configFolder } from "./config-folder.ts";
import { isHookName } from "@zambil/core/is-hook-name";
import { join } from "node:path";
import { right } from "@zambil/core/either";

/** zambil's own settings file, `zambil.json`, which the plugin reads. */
function settingsPath(environment: HarnessEnvironment): string {
  return join(configFolder(environment), "zambil.json");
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
  readInput: (raw) => readPluginInput(raw, { installHint: "zambil install --harness opencode" }),
  writeOutput: writeWireOutput,
  zambilNameOf: (hookEvent) => (isHookName(hookEvent) ? hookEvent : undefined),
  connect: (settings, options: ConnectOptions) => right(connectHooks(settings, options)),
  disconnect: disconnectHooks,
  report: reportHooks,
};
