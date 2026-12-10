import {
  connectHooks,
  type ConnectOptions,
  disconnectHooks,
  reportHooks,
} from "@zambil/core/zambil-json";
import { type Harness, type HarnessEnvironment } from "@zambil/core/harness";
import { isZambilExtension, piExtension } from "./extension.ts";
import { readPluginInput, writeWireOutput } from "@zambil/core/plugin-wire";
import { configFolder } from "./config-folder.ts";
import { isHookName } from "@zambil/core/is-hook-name";
import { join } from "node:path";
import { right } from "@zambil/core/either";

/** zambil's own settings file, `zambil.json`, which the extension reads. */
function settingsPath(environment: HarnessEnvironment): string {
  return join(configFolder(environment), "zambil.json");
}

/**
 * The Pi harness: its extension sends the JSON of each hook to `zambil hook` and reads the JSON back,
 * and zambil keeps its hook commands in the `zambil.json` file that the extension reads.
 */
export const piHarness: Harness = {
  id: "pi",
  name: "Pi",
  settingsPath,
  ownsSettingsFile: true,
  files: (environment) => [
    {
      noun: "extension",
      path: join(configFolder(environment), "extensions", "zambil.ts"),
      text: piExtension({ settingsPath: settingsPath(environment) }),
      isZambils: isZambilExtension,
    },
  ],
  oldFiles: () => [],
  showsMessage: false,
  startsAtFirstPrompt: true,
  hooks: ["session-start", "prompt"],
  readInput: (raw) => readPluginInput(raw, { installHint: "zambil install --harness pi" }),
  writeOutput: writeWireOutput,
  zambilNameOf: (hookEvent) => (isHookName(hookEvent) ? hookEvent : undefined),
  connect: (settings, options: ConnectOptions) => right(connectHooks(settings, options)),
  disconnect: disconnectHooks,
  report: reportHooks,
};
