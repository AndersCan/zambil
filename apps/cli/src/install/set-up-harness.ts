import {
  harnessOf,
  isClaudeCode,
  isOpenCode,
  isWrittenSaveSkill,
  isZambilPlugin,
  opencodePlugin,
  pluginPath,
  saveSkillPath,
  settingsPath,
} from "../harness.ts";
import { left, right, wrap } from "@zambil/core/either";
import { readOptionalText, replaceText } from "./text-file.ts";
import { rm, rmdir } from "node:fs/promises";
import { changeSettings } from "./settings-file.ts";
import type { CommandRunOptions } from "../command.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { countSearchTexts } from "../index/count-search-texts.ts";
import { dirname } from "node:path";
import type { Either } from "@zambil/core/either";
import type { HarnessId } from "../harness.ts";
import { hooksToInstall } from "../hook-engine/hooks-to-install.ts";
import { installHookCommand } from "./install-hook-command.ts";
import { isNever } from "@zambil/core/is-never";
import type { SaveResult } from "./settings-file.ts";

/** `offline` skips the model download. */
export type NetworkMode = "online" | "offline";

/** The full path of `zambil` on the `PATH`, the network mode, the harness, and what the command got. */
export interface SetUpHarnessOptions {
  zambilPath: string;
  network: NetworkMode;
  harness: HarnessId;
  run: CommandRunOptions;
}

/**
 * Removes the zambil-save skill that an earlier version wrote. A file with any other text is the
 * user's, so it stays, and zambil says so.
 */
export async function removeSaveSkill(options: CommandRunOptions): Promise<void> {
  const { output } = options;
  const path = saveSkillPath(options.config);
  const text = await readOptionalText(path);
  if (!text.ok) {
    output.error(`zambil kept the zambil-save skill: ${text.error}\n`);
    return;
  }
  if (text.value === undefined) return;
  if (!isWrittenSaveSkill(text.value)) {
    output.write(`Kept ${path}, because it is not the text that zambil wrote.\n`);
    return;
  }
  const removed = await wrap(rm(path));
  if (!removed.ok) {
    output.error(`zambil cannot remove ${path}: ${String(removed.error)}\n`);
    return;
  }
  // A folder with other files of the user stays.
  await wrap(rmdir(dirname(path)));
  output.write(`Removed the zambil-save skill from ${path}.\n`);
}

async function indexNotes(repo: ConfigurationRepo, options: CommandRunOptions): Promise<void> {
  const { output } = options;
  const loaded = await wrap(import("@zambil/embed/open-note-search"));
  if (!loaded.ok) {
    output.error(
      `zambil cannot load the embedder for similar notes: ${String(loaded.error)}\nThe hooks work without it.\n`,
    );
    return;
  }
  const noteSearch = await loaded.value.openNoteSearch(options.config.environment, {
    report: (message) => output.write(`${message}\n`),
    download: "allow",
  });
  const summary = noteSearch.ok
    ? await noteSearch.value.index(repo, { removedTexts: "drop" })
    : noteSearch;
  if (!summary.ok) {
    output.error(
      `zambil cannot index the notes for similar notes: ${summary.error}\nRun \`zambil index\` when you are online.\n`,
    );
    return;
  }
  const { texts, path } = summary.value;
  const count = countSearchTexts(texts);
  output.write(`Indexed ${count} for similar notes in ${path}.\n`);
}

/** The message for a file that changed, and for a file that already held the change. */
interface DescribeSaveOptions {
  changed: string;
  unchanged: string;
}

function describeSave(result: SaveResult, options: DescribeSaveOptions): string {
  return result === "changed" ? options.changed : options.unchanged;
}

/** The OpenCode plugin file to write, and whether it already holds that text. */
interface PluginChange {
  path: string;
  text: string;
  upToDate: boolean;
}

/**
 * Checks the OpenCode plugin before anything changes. A file with any other text is the user's, so it
 * stays and nothing else changes.
 */
async function checkPlugin(
  settingsFile: string,
  options: InstallHandlersOptions,
): Promise<Either<string, PluginChange>> {
  const path = pluginPath(options.run.config);
  const text = opencodePlugin({ settingsPath: settingsFile });
  const current = await readOptionalText(path);
  if (!current.ok) return left(`zambil changed nothing in ${path}: ${current.error}`);
  if (current.value !== undefined && !isZambilPlugin(current.value)) {
    return left(
      `zambil changed nothing: ${path} is not a plugin that zambil wrote. Move it, then run zambil install --harness opencode again.`,
    );
  }
  return right({ path, text, upToDate: current.value === text });
}

interface WritePluginOptions {
  settingsFile: string;
  run: CommandRunOptions;
}

async function writePlugin(
  change: PluginChange,
  options: WritePluginOptions,
): Promise<Either<string, undefined>> {
  const { output } = options.run;
  const { path, text } = change;
  if (change.upToDate) {
    output.write(`In ${path}, the zambil plugin is up to date.\n`);
    return right(undefined);
  }
  const written = await replaceText(path, { text });
  if (!written.ok) {
    return left(
      `zambil changed ${options.settingsFile}, but did not write ${path}: ${written.error}. Fix the folder, then run zambil install --harness opencode again.`,
    );
  }
  output.write(`Installed the zambil plugin in ${path}.\n`);
  return right(undefined);
}

interface InstallHandlersOptions {
  zambilPath: string;
  harness: HarnessId;
  run: CommandRunOptions;
}

async function installHandlers(
  repo: ConfigurationRepo,
  options: InstallHandlersOptions,
): Promise<Either<string, undefined>> {
  const { config, output } = options.run;
  const harness = harnessOf(options.harness);
  const hookNames = hooksToInstall(repo.notes, harness);
  const { zambilPath } = options;
  const command = await installHookCommand(repo.root, {
    config,
    zambilPath,
    harness: options.harness,
  });
  const path = settingsPath(config, options.harness);
  let plugin: PluginChange | undefined;
  if (isOpenCode(options.harness)) {
    const checked = await checkPlugin(path, options);
    if (!checked.ok) return checked;
    plugin = checked.value;
  }
  const saved = await changeSettings(path, {
    change: (settings) => harness.connect(settings, { hooks: hookNames, command }),
  });
  if (!saved.ok) return left(`zambil changed nothing in ${path}: ${saved.error}`);
  if (plugin !== undefined) {
    const written = await writePlugin(plugin, { settingsFile: path, run: options.run });
    if (!written.ok) return written;
  }
  const hookText = hookNames.join(", ");
  const hooks = `the zambil hooks (${hookText})`;
  const hooksMessage = describeSave(saved.value, {
    changed: `Installed ${hooks} in ${path}.`,
    unchanged: `In ${path}, ${hooks} are up to date.`,
  });
  output.write(`${hooksMessage}\n`);
  if (isOpenCode(options.harness) && hookNames.includes("session-start")) {
    output.write(
      "OpenCode cannot add notes when a session starts, so zambil adds the session-start notes at the first prompt.\n",
    );
  }
  output.write(`The hooks read the configuration repo ${repo.root}.\n`);
  return right(undefined);
}

/** Offline, it skips the model download and says so. */
function offlineStep(options: SetUpHarnessOptions): void {
  switch (options.network) {
    case "online":
      return;
    case "offline":
      options.run.output.write(
        "Skipped the model, because of --offline. Run this command again when you are online.\n",
      );
      return;
    default:
      isNever(options.network);
  }
}

/** Online, it indexes the notes last, so that a slow model download never holds back the hooks. */
async function indexStep(repo: ConfigurationRepo, options: SetUpHarnessOptions): Promise<void> {
  switch (options.network) {
    case "online":
      await indexNotes(repo, options.run);
      return;
    case "offline":
      return;
    default:
      isNever(options.network);
  }
}

/**
 * Adds the hooks that the notes name to the harness, and removes the zambil-save skill of an earlier
 * version. OpenCode also gets the plugin that runs the hooks. Online, it indexes the
 * notes last. It never changes a note. A failed index is reported, not an error.
 */
export async function setUpHarness(
  repo: ConfigurationRepo,
  options: SetUpHarnessOptions,
): Promise<Either<string, undefined>> {
  offlineStep(options);
  const handlers = await installHandlers(repo, options);
  if (!handlers.ok) return handlers;
  if (isClaudeCode(options.harness)) await removeSaveSkill(options.run);
  await indexStep(repo, options);
  return right(undefined);
}
