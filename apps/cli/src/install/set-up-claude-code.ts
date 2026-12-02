import { left, right, wrap } from "@zambil/core/either";
import { rm, rmdir } from "node:fs/promises";
import { readOptionalText } from "./text-file.ts";
import { dirname } from "node:path";
import { saveSkillPath, settingsPath } from "./claude-paths.ts";
import { changeSettings } from "./settings-file.ts";
import type { CommandRunOptions } from "../command.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { countSearchTexts } from "../index/count-search-texts.ts";
import type { Either } from "@zambil/core/either";
import { eventOf } from "@zambil/claude-code/hook-names";
import { hooksToInstall } from "@zambil/claude-code/hooks-to-install";
import { installHookCommand } from "./install-hook-command.ts";
import { installHooks } from "@zambil/claude-code/settings-hooks";
import { isNever } from "@zambil/core/is-never";
import type { Note } from "@zambil/core/note";
import type { SaveResult } from "./settings-file.ts";
import { isWrittenSaveSkill } from "@zambil/claude-code/save-skill";

/** `offline` skips the model download. */
export type NetworkMode = "online" | "offline";

/** The full path of `zambil` on the `PATH`, the network mode, and what the command got. */
export interface SetUpClaudeCodeOptions {
  zambilPath: string;
  network: NetworkMode;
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

/** The hook names in the notes that zambil does not know, so install leaves them out. */
function skippedHooks(notes: Note[]): string[] {
  const skipped = new Set<string>();
  for (const note of notes) {
    for (const hook of note.hooks) {
      if (eventOf(hook) === undefined) skipped.add(hook);
    }
  }
  return [...skipped];
}

interface InstallHandlersOptions {
  zambilPath: string;
  run: CommandRunOptions;
}

async function installHandlers(
  repo: ConfigurationRepo,
  options: InstallHandlersOptions,
): Promise<Either<string, undefined>> {
  const { config, output } = options.run;
  const hookNames = hooksToInstall(repo.notes);
  const { zambilPath } = options;
  const command = await installHookCommand(repo.root, { config, zambilPath });
  const path = settingsPath(config);
  const saved = await changeSettings(path, {
    change: (settings) => installHooks(settings, { command, hookNames }),
  });
  if (!saved.ok) return left(`zambil changed nothing in ${path}: ${saved.error}`);
  const hookText = hookNames.join(", ");
  const hooks = `the zambil hooks (${hookText})`;
  const hooksMessage = describeSave(saved.value, {
    changed: `Installed ${hooks} in ${path}.`,
    unchanged: `In ${path}, ${hooks} are up to date.`,
  });
  output.write(`${hooksMessage}\n`);
  output.write(`The hooks read the configuration repo ${repo.root}.\n`);
  const skipped = skippedHooks(repo.notes);
  if (skipped.length > 0) {
    const names = skipped.join(", ");
    output.write(`Skipped ${names}, because zambil never answers there.\n`);
  }
  return right(undefined);
}

/** Offline, it skips the model download and says so. */
function offlineStep(options: SetUpClaudeCodeOptions): void {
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
async function indexStep(repo: ConfigurationRepo, options: SetUpClaudeCodeOptions): Promise<void> {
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
 * Adds the hooks that the notes name to Claude Code, and removes the zambil-save skill of an earlier
 * version. Online, it indexes the notes last. It never changes a note. A failed index is reported, not
 * an error.
 */
export async function setUpClaudeCode(
  repo: ConfigurationRepo,
  options: SetUpClaudeCodeOptions,
): Promise<Either<string, undefined>> {
  offlineStep(options);
  const handlers = await installHandlers(repo, options);
  if (!handlers.ok) return handlers;
  await removeSaveSkill(options.run);
  await indexStep(repo, options);
  return right(undefined);
}
