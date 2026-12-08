import { isZambilPlugin, opencodePlugin, pluginPath, settingsPath } from "../harness.ts";
import type { CliConfig } from "../config.ts";
import { quoteArgument } from "@zambil/core/quote-argument";
import { readOptionalText } from "../install/text-file.ts";

/** Why the OpenCode plugin is not the one that zambil install writes now, and the fixes that come before install. */
export interface PluginCheck {
  problems: string[];
  fixes: string[];
}

/** Why the OpenCode plugin that runs the hooks is not the one that zambil install writes now. Empty when it is. */
export async function pluginProblems(config: CliConfig): Promise<PluginCheck> {
  const path = pluginPath(config);
  const text = await readOptionalText(path);
  const none: PluginCheck = { problems: [], fixes: [] };
  if (!text.ok) {
    return { ...none, problems: [`The OpenCode plugin ${path} cannot be read: ${text.error}.`] };
  }
  if (text.value === undefined) {
    return {
      ...none,
      problems: [`The OpenCode plugin ${path} is missing, so OpenCode runs no zambil hook.`],
    };
  }
  if (!isZambilPlugin(text.value)) {
    const quoted = quoteArgument(path);
    const backup = quoteArgument(`${path}.mine`);
    const keep = `mv ${quoted} ${backup}   # keep your plugin under another name`;
    const earlier = await readOptionalText(`${path}.mine`);
    const hasEarlier = !earlier.ok || earlier.value !== undefined;
    const moveEarlier = `mv ${backup} ${quoteArgument(`${path}.mine.old`)}   # keep the older backup under another name first`;
    return {
      problems: [`${path} is not a plugin that zambil wrote, so zambil does not run it.`],
      fixes: hasEarlier ? [moveEarlier, keep] : [keep],
    };
  }
  const expected = opencodePlugin({ settingsPath: settingsPath(config, "opencode") });
  if (text.value !== expected) {
    return {
      ...none,
      problems: [
        `The OpenCode plugin ${path} differs from the one that zambil install writes now.`,
      ],
    };
  }
  return none;
}
