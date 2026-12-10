import type { HarnessFile, OldHarnessFile } from "@zambil/core/harness";
import { left, right, wrap } from "@zambil/core/either";
import { readOptionalText, replaceText } from "../install/text-file.ts";
import { rm, rmdir } from "node:fs/promises";
import type { CommandOutput } from "../command.ts";
import { dirname } from "node:path";
import type { Either } from "@zambil/core/either";

function unsafeRemoveFile(path: string): Promise<void> {
  return rm(path);
}

function unsafeRemoveFolder(path: string): Promise<void> {
  return rmdir(path);
}

/** A harness file to write, and whether it already holds that text. */
export interface FileChange {
  file: HarnessFile;
  upToDate: boolean;
}

/** The command to run again after a fix, such as `zambil install --harness opencode`. */
export interface CheckFilesOptions {
  install: string;
}

async function checkFile(
  file: HarnessFile,
  options: CheckFilesOptions,
): Promise<Either<string, FileChange>> {
  const current = await readOptionalText(file.path);
  if (!current.ok) return left(`zambil changed nothing in ${file.path}: ${current.error}`);
  if (current.value !== undefined && !file.isZambils(current.value)) {
    return left(
      `zambil changed nothing: ${file.path} is not a ${file.noun} that zambil wrote. Move it, then run ${options.install} again.`,
    );
  }
  return right({ file, upToDate: current.value === file.text });
}

/**
 * Checks the files of a harness before anything changes. A file with any other text is the user's, so
 * it stays and nothing else changes.
 */
export async function checkFiles(
  files: readonly HarnessFile[],
  options: CheckFilesOptions,
): Promise<Either<string, FileChange[]>> {
  const checked = await Promise.all(files.map((file) => checkFile(file, options)));
  const changes: FileChange[] = [];
  for (const result of checked) {
    if (!result.ok) return result;
    changes.push(result.value);
  }
  return right(changes);
}

/** The settings file that changed before the files, the command to run again, and where messages go. */
export interface WriteFilesOptions {
  settingsFile: string;
  install: string;
  output: CommandOutput;
}

async function writeFile(
  change: FileChange,
  options: WriteFilesOptions,
): Promise<Either<string, string>> {
  const { file } = change;
  if (change.upToDate) return right(`In ${file.path}, the zambil ${file.noun} is up to date.\n`);
  const written = await replaceText(file.path, { text: file.text });
  if (!written.ok) {
    return left(
      `zambil changed ${options.settingsFile}, but did not write ${file.path}: ${written.error}. Fix the folder, then run ${options.install} again.`,
    );
  }
  return right(`Installed the zambil ${file.noun} in ${file.path}.\n`);
}

/** Writes the files that are not up to date, and says what it did. */
export async function writeFiles(
  changes: readonly FileChange[],
  options: WriteFilesOptions,
): Promise<Either<string, undefined>> {
  const results = await Promise.all(changes.map((change) => writeFile(change, options)));
  for (const result of results) {
    if (!result.ok) return result;
    options.output.write(result.value);
  }
  return right(undefined);
}

/** Where messages go, and the functions that remove a file and an empty folder. */
export interface RemoveFilesOptions {
  output: CommandOutput;
  removeFile?: (path: string) => Promise<void>;
  removeFolder?: (path: string) => Promise<void>;
}

/** What removing one file did: a message for the user, or an error. */
type Removal = { kind: "none" } | { kind: "write" | "error"; text: string };

async function removeFile(file: HarnessFile, options: RemoveFilesOptions): Promise<Removal> {
  const { removeFile: remove = unsafeRemoveFile } = options;
  const text = await readOptionalText(file.path);
  if (!text.ok) return { kind: "error", text: `zambil cannot read ${file.path}: ${text.error}\n` };
  if (text.value === undefined) return { kind: "none" };
  if (!file.isZambils(text.value)) {
    return {
      kind: "write",
      text: `Kept ${file.path}, because it is not the text that zambil wrote.\n`,
    };
  }
  const removed = await wrap(remove(file.path));
  if (!removed.ok) return { kind: "error", text: `zambil cannot remove ${file.path}\n` };
  return { kind: "write", text: `Removed the zambil ${file.noun} from ${file.path}.\n` };
}

function report(removals: readonly Removal[], output: CommandOutput): void {
  for (const removal of removals) {
    switch (removal.kind) {
      case "write":
        output.write(removal.text);
        break;
      case "error":
        output.error(removal.text);
        break;
      default:
        break;
    }
  }
}

/** Removes each file that zambil wrote. Any other text is the user's, so it stays. */
export async function removeFiles(
  files: readonly HarnessFile[],
  options: RemoveFilesOptions,
): Promise<void> {
  const removals = await Promise.all(files.map((file) => removeFile(file, options)));
  report(removals, options.output);
}

async function removeOldFile(file: OldHarnessFile, options: RemoveFilesOptions): Promise<Removal> {
  const { removeFile: remove = unsafeRemoveFile, removeFolder = unsafeRemoveFolder } = options;
  const text = await readOptionalText(file.path);
  if (!text.ok) return { kind: "error", text: `zambil kept ${file.name}: ${text.error}\n` };
  if (text.value === undefined) return { kind: "none" };
  if (!file.isZambils(text.value)) {
    return {
      kind: "write",
      text: `Kept ${file.path}, because it is not the text that zambil wrote.\n`,
    };
  }
  const removed = await wrap(remove(file.path));
  if (!removed.ok) {
    return { kind: "error", text: `zambil cannot remove ${file.path}: ${String(removed.error)}\n` };
  }
  // A folder with other files of the user stays.
  await wrap(removeFolder(dirname(file.path)));
  return { kind: "write", text: `Removed ${file.name} from ${file.path}.\n` };
}

/**
 * Removes each file that an earlier version of zambil wrote, and its folder when the folder is then
 * empty. A file with any other text is the user's, so it stays, and zambil says so.
 */
export async function removeOldFiles(
  files: readonly OldHarnessFile[],
  options: RemoveFilesOptions,
): Promise<void> {
  const removals = await Promise.all(files.map((file) => removeOldFile(file, options)));
  report(removals, options.output);
}
