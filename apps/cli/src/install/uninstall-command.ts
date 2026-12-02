import type { Command, CommandRunOptions, ExitCode } from "../command.ts";
import { settingsPath } from "./claude-paths.ts";
import { changeSettings } from "./settings-file.ts";
import { parseCommandArgs } from "../parse-command-args.ts";
import { removeSaveSkill } from "./set-up-claude-code.ts";
import { sharedOptions } from "../parse-command-args.ts";
import { uninstallHooks } from "@zambil/claude-code/settings-hooks";

async function runUninstall(options: CommandRunOptions): Promise<ExitCode> {
  const { output } = options;
  const parsed = parseCommandArgs({ args: options.args, options: sharedOptions });
  if (!parsed.ok) {
    output.error(`${parsed.error}\n${uninstallCommand.usage}\n`);
    return 2;
  }
  const path = settingsPath(options.config);
  const saved = await changeSettings(path, { change: uninstallHooks });
  if (!saved.ok) {
    output.error(`zambil changed nothing in ${path}: ${saved.error}\n`);
    await removeSaveSkill(options);
    return 1;
  }
  const message =
    saved.value === "changed"
      ? `Removed the zambil hooks from ${path}.`
      : `${path} has no zambil hooks.`;
  output.write(`${message}\n`);
  await removeSaveSkill(options);
  const advice =
    saved.value === "changed" ? " Start a new Claude Code session to stop the hooks." : "";
  output.write(`zambil changed no note.${advice}\n`);
  return 0;
}

/** `zambil uninstall`: removes what `zambil install` added to Claude Code, and nothing else. */
export const uninstallCommand: Command = {
  summary: "Remove the zambil hooks from Claude Code.",
  usage: "Usage: zambil uninstall [--repo <path>]",
  details:
    "It removes every hook that runs `zambil hook` and keeps every other setting and hook. It also removes the zambil-save skill of an earlier version, unless someone edited it. It never changes a note.",
  options: [
    {
      flag: "--repo <path>",
      text: "Accepted, so that the same --repo works for every command. It does not read the repo.",
    },
  ],
  run: runUninstall,
};
