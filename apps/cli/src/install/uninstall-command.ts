import { changeSettings, readSettings } from "./settings-file.ts";
import type { Command, CommandRunOptions, ExitCode } from "../command.ts";
import { harnessEnvironment, harnessUsage, parseHarness, settingsPath } from "../harness.ts";
import {
  harnessOption,
  harnessOptionHelp,
  parseCommandArgs,
  sharedOptions,
} from "../parse-command-args.ts";
import { removeFiles, removeOldFiles } from "../harness-files/harness-files.ts";
import { rm } from "node:fs/promises";

/**
 * Deletes `zambil.json` when uninstall leaves it with no settings at all, or only an empty
 * `hooks` object. Install creates that file for zambil's hooks alone, so an empty one is
 * zambil's leftover. Any other setting in it is the user's, so the file stays.
 */
async function removeEmptyHooksFile(path: string): Promise<void> {
  const settings = await readSettings(path);
  if (!settings.ok) return;
  const keys = Object.keys(settings.value);
  const hooks: unknown = settings.value.hooks;
  const isEmpty = keys.length === 0 || (keys.length === 1 && isEmptyObject(hooks));
  if (isEmpty) await rm(path, { force: true });
}

function isEmptyObject(value: unknown): boolean {
  return typeof value === "object" && value !== null && Object.keys(value).length === 0;
}

async function runUninstall(options: CommandRunOptions): Promise<ExitCode> {
  const { output } = options;
  const parsed = parseCommandArgs({
    args: options.args,
    options: { ...sharedOptions, ...harnessOption },
  });
  if (!parsed.ok) {
    output.error(`${parsed.error}\n${uninstallCommand.usage}\n`);
    return 2;
  }
  const chosen = parseHarness(parsed.value.values.harness);
  if (!chosen.ok) {
    output.error(`${chosen.error}\n${uninstallCommand.usage}\n`);
    return 2;
  }
  const adapter = chosen.value;
  const environment = harnessEnvironment(options.config);
  const path = settingsPath(options.config, adapter);
  const saved = await changeSettings(path, {
    change: (settings) => adapter.disconnect(settings),
  });
  if (!saved.ok) {
    output.error(`zambil changed nothing in ${path}: ${saved.error}\n`);
    await removeOldFiles(adapter.oldFiles(environment), { output });
    return 1;
  }
  const message =
    saved.value === "changed"
      ? `Removed the zambil hooks from ${path}.`
      : `${path} has no zambil hooks.`;
  output.write(`${message}\n`);
  if (adapter.ownsSettingsFile) await removeEmptyHooksFile(path);
  await removeFiles(adapter.files(environment), { output });
  await removeOldFiles(adapter.oldFiles(environment), { output });
  const advice =
    saved.value === "changed" ? ` Start a new ${adapter.name} session to stop the hooks.` : "";
  output.write(`zambil changed no note.${advice}\n`);
  return 0;
}

/** `zambil uninstall`: removes what `zambil install` added to the harness, and nothing else. */
export const uninstallCommand: Command = {
  summary: "Remove the zambil hooks from the harness.",
  usage: `Usage: zambil uninstall [--repo <path>] ${harnessUsage}`,
  details:
    "It removes every hook that runs `zambil hook` and keeps every other setting and hook. It also removes the files that zambil wrote for that harness, and those of an earlier version, unless someone edited them. It never changes a note.",
  options: [
    {
      flag: "--repo <path>",
      text: "Accepted, so that the same --repo works for every command. It does not read the repo.",
    },
    harnessOptionHelp,
  ],
  run: runUninstall,
};
