import { checkFiles, removeOldFiles, writeFiles } from "../harness-files/harness-files.ts";
import { harnessEnvironment, harnessFlag, settingsPath } from "../harness.ts";
import { left, right, wrap } from "@zambil/core/either";
import { changeSettings } from "./settings-file.ts";
import type { CommandRunOptions } from "../command.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { countSearchTexts } from "../index/count-search-texts.ts";
import type { Either } from "@zambil/core/either";
import type { FileChange } from "../harness-files/harness-files.ts";
import type { Harness } from "@zambil/core/harness";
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
  harness: Harness;
  run: CommandRunOptions;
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

interface InstallHandlersOptions {
  zambilPath: string;
  harness: Harness;
  run: CommandRunOptions;
}

async function installHandlers(
  repo: ConfigurationRepo,
  options: InstallHandlersOptions,
): Promise<Either<string, undefined>> {
  const { config, output } = options.run;
  const { harness } = options;
  const environment = harnessEnvironment(config);
  const install = `zambil install${harnessFlag(harness)}`;
  const hookNames = hooksToInstall(repo.notes, harness);
  const { zambilPath } = options;
  const command = await installHookCommand(repo.root, {
    config,
    zambilPath,
    harness,
  });
  const path = settingsPath(config, harness);
  const checked = await checkFiles(harness.files(environment), { install });
  if (!checked.ok) return left(checked.error);
  const changes: FileChange[] = checked.value;
  const saved = await changeSettings(path, {
    change: (settings) => harness.connect(settings, { hooks: hookNames, command }),
  });
  if (!saved.ok) return left(`zambil changed nothing in ${path}: ${saved.error}`);
  const written = await writeFiles(changes, { settingsFile: path, install, output });
  if (!written.ok) return written;
  const hookText = hookNames.join(", ");
  const hooks = `the zambil hooks (${hookText})`;
  const hooksMessage = describeSave(saved.value, {
    changed: `Installed ${hooks} in ${path}.`,
    unchanged: `In ${path}, ${hooks} are up to date.`,
  });
  output.write(`${hooksMessage}\n`);
  if (harness.startsAtFirstPrompt && hookNames.includes("session-start")) {
    output.write(
      `${harness.name} cannot add notes when a session starts, so zambil adds the session-start notes at the first prompt.\n`,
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
 * Adds the hooks that the notes name to the harness, and writes the files that the harness needs next
 * to its settings, such as a plugin. It also removes the files that an earlier version of zambil wrote.
 * Online, it indexes the notes last. It never changes a note. A failed index is reported, not an error.
 */
export async function setUpHarness(
  repo: ConfigurationRepo,
  options: SetUpHarnessOptions,
): Promise<Either<string, undefined>> {
  offlineStep(options);
  const handlers = await installHandlers(repo, options);
  if (!handlers.ok) return handlers;
  const oldFiles = options.harness.oldFiles(harnessEnvironment(options.run.config));
  await removeOldFiles(oldFiles, { output: options.run.output });
  await indexStep(repo, options);
  return right(undefined);
}
