import { changeSettings, readSettings } from "./settings-file.ts";
import type { Command, CommandRunOptions, ExitCode } from "../command.ts";
import {
  harnessOf,
  isClaudeCode,
  isOpenCode,
  parseHarnessId,
  pluginPath,
  settingsPath,
} from "../harness.ts";
import {
  harnessOption,
  harnessOptionHelp,
  parseCommandArgs,
  sharedOptions,
} from "../parse-command-args.ts";
import type { HarnessId } from "../harness.ts";
import { isZambilPlugin } from "../harness.ts";
import { readOptionalText } from "./text-file.ts";
import { removeSaveSkill } from "./set-up-harness.ts";
import { rm } from "node:fs/promises";

/** Removes the OpenCode plugin when zambil wrote it. Any other text is the user's, so it stays. */
async function removePlugin(options: CommandRunOptions): Promise<void> {
  const { output } = options;
  const path = pluginPath(options.config);
  const text = await readOptionalText(path);
  if (!text.ok) {
    output.error(`zambil cannot read ${path}: ${text.error}\n`);
    return;
  }
  if (text.value === undefined) return;
  if (!isZambilPlugin(text.value)) {
    output.write(`Kept ${path}, because it is not the text that zambil wrote.\n`);
    return;
  }
  const removed = await rm(path).then(
    () => true,
    () => false,
  );
  if (removed) output.write(`Removed the zambil plugin from ${path}.\n`);
  else output.error(`zambil cannot remove ${path}\n`);
}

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
  const harnessId = parseHarnessId(parsed.value.values.harness);
  if (!harnessId.ok) {
    output.error(`${harnessId.error}\n${uninstallCommand.usage}\n`);
    return 2;
  }
  const id: HarnessId = harnessId.value;
  const harness = harnessOf(id);
  const path = settingsPath(options.config, id);
  const saved = await changeSettings(path, { change: (settings) => harness.disconnect(settings) });
  if (!saved.ok) {
    output.error(`zambil changed nothing in ${path}: ${saved.error}\n`);
    if (isClaudeCode(id)) await removeSaveSkill(options);
    return 1;
  }
  const message =
    saved.value === "changed"
      ? `Removed the zambil hooks from ${path}.`
      : `${path} has no zambil hooks.`;
  output.write(`${message}\n`);
  if (isOpenCode(id)) {
    await removeEmptyHooksFile(path);
    await removePlugin(options);
  } else {
    await removeSaveSkill(options);
  }
  const advice =
    saved.value === "changed" ? ` Start a new ${harness.name} session to stop the hooks.` : "";
  output.write(`zambil changed no note.${advice}\n`);
  return 0;
}

/** `zambil uninstall`: removes what `zambil install` added to the harness, and nothing else. */
export const uninstallCommand: Command = {
  summary: "Remove the zambil hooks from the harness.",
  usage: "Usage: zambil uninstall [--repo <path>] [--harness claude-code|opencode]",
  details:
    "It removes every hook that runs `zambil hook` and keeps every other setting and hook. It also removes the zambil-save skill of an earlier version, unless someone edited it. It never changes a note.",
  options: [
    {
      flag: "--repo <path>",
      text: "Accepted, so that the same --repo works for every command. It does not read the repo.",
    },
    harnessOptionHelp,
  ],
  run: runUninstall,
};
