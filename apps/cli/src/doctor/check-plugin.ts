import { isZambilPlugin, opencodePlugin, pluginPath, settingsPath } from "../harness.ts";
import type { CliConfig } from "../config.ts";
import { readOptionalText } from "../install/text-file.ts";

/** Why the OpenCode plugin that runs the hooks is not the one that zambil install writes now. Empty when it is. */
export async function pluginProblems(config: CliConfig): Promise<string[]> {
  const path = pluginPath(config);
  const text = await readOptionalText(path);
  if (!text.ok) return [`The OpenCode plugin ${path} cannot be read: ${text.error}.`];
  if (text.value === undefined) {
    return [`The OpenCode plugin ${path} is missing, so OpenCode runs no zambil hook.`];
  }
  if (!isZambilPlugin(text.value)) {
    return [`${path} is not a plugin that zambil wrote, so zambil does not run it.`];
  }
  const expected = opencodePlugin({ settingsPath: settingsPath(config, "opencode") });
  if (text.value !== expected) {
    return [`The OpenCode plugin ${path} differs from the one that zambil install writes now.`];
  }
  return [];
}
