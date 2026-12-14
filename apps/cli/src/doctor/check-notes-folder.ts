import type { CheckResult } from "./check-result.ts";
import type { CliConfig } from "../config.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { Either } from "@zambil/core/either";
import { dirname } from "node:path";
import { existsSync, lstatSync } from "node:fs";
import { freeBackupName } from "./free-backup-name.ts";
import { isNever } from "@zambil/core/is-never";
import { locateRepo } from "@zambil/core/locate-repo";
import { openRepo } from "../open-repo.ts";
import type { OpenRepoOptions } from "../open-repo.ts";
import { quoteArgument } from "@zambil/core/quote-argument";
import type { LocateRepoError, LocateRepoOptions, RepoLocation } from "@zambil/core/locate-repo";

/** The disk checks that the fixes make. A test passes a fake. */
export interface NotesFolderFiles {
  exists: (candidate: string) => boolean;
  entryExists: (candidate: string) => boolean;
}

/** The `--repo` flag that the user gave, if any, and the seams that a test replaces. */
export interface CheckNotesFolderOptions {
  repoFlag: string | undefined;
  /** The disk checks for the fixes; the real disk when not given. */
  files?: NotesFolderFiles;
  /** Finds the notes folder; the real locate when not given. */
  locate?: (options: LocateRepoOptions) => Either<LocateRepoError, RepoLocation>;
  /** Opens the notes folder; the real open when not given. */
  open?: (options: OpenRepoOptions) => Either<string, ConfigurationRepo>;
}

/** The result for the report, and the repo for the checks that need it. */
export interface NotesFolderCheck {
  result: CheckResult;
  repo: ConfigurationRepo | undefined;
}

/** The init line for a new notes folder. The unset variable makes the shell stop before zambil runs. */
const NEW_FOLDER_INIT =
  'zambil init "${NEW_FOLDER:?set NEW_FOLDER to the new folder first}"   # if you moved the folder';

interface SourceFixesOptions {
  notAFolder: boolean;
  files: NotesFolderFiles;
}

interface BlockingEntryOptions {
  exists: (candidate: string) => boolean;
}

/** The path itself, or its nearest ancestor that exists: the entry that blocks a folder from being made. */
export function blockingEntry(path: string, options: BlockingEntryOptions): string {
  const { exists } = options;
  let candidate = path;
  while (!exists(candidate) && dirname(candidate) !== candidate) {
    candidate = dirname(candidate);
  }
  return candidate;
}

/** The real disk checks for the fixes. */
const unsafeNotesFolderFiles: NotesFolderFiles = {
  exists: (candidate) => existsSync(candidate),
  entryExists: (candidate) => unsafeEntryExists(candidate),
};

/** Whether anything sits at the path, a dangling symlink included. */
function unsafeEntryExists(candidate: string): boolean {
  try {
    return Boolean(lstatSync(candidate));
  } catch {
    return false;
  }
}

function sourceFixes(location: RepoLocation, options: SourceFixesOptions): string[] {
  const { source } = location;
  switch (source) {
    case "user-config": {
      if (options.notAFolder) {
        const blocking = blockingEntry(location.root, { exists: options.files.exists });
        const quoted = quoteArgument(blocking);
        const backup = quoteArgument(
          freeBackupName(blocking, { exists: options.files.entryExists }),
        );
        return [
          NEW_FOLDER_INIT,
          `mv ${quoted} ${backup}   # move the file out of the way, then run zambil init to start over`,
        ];
      }
      return [NEW_FOLDER_INIT, "zambil init   # to start over with a new, empty folder there"];
    }
    case "environment":
      return ["unset ZAMBIL_REPO   # then zambil reads the user config file, or run zambil init"];
    case "flag": {
      const folder = quoteArgument(location.root);
      if (options.notAFolder) {
        const blocking = blockingEntry(location.root, { exists: options.files.exists });
        const moved = quoteArgument(blocking);
        const backup = quoteArgument(
          freeBackupName(blocking, { exists: options.files.entryExists }),
        );
        return [
          `mv ${moved} ${backup}   # move the file out of the way, then create the folder`,
          `mkdir -p ${folder}   # or run zambil doctor --repo <the right folder>`,
        ];
      }
      return [`mkdir -p ${folder}   # or run zambil doctor --repo <the right folder>`];
    }
    default:
      return isNever(source);
  }
}

/** Whether the notes folder exists and zambil can read it. */
export function checkNotesFolder(
  config: CliConfig,
  options: CheckNotesFolderOptions,
): NotesFolderCheck {
  const { repoFlag } = options;
  const locate = options.locate ?? locateRepo;
  const open = options.open ?? openRepo;
  const files = options.files ?? unsafeNotesFolderFiles;
  const located = locate({ flag: repoFlag, environment: config.environment });
  if (!located.ok) {
    const result: CheckResult = {
      level: "skip",
      text: "The notes folder: zambil does not know where it is.",
    };
    return { result, repo: undefined };
  }
  const opened = open({ flag: repoFlag, config });
  if (opened.ok) {
    const { root, notes } = opened.value;
    const count = notes.length === 1 ? "1 note" : `${notes.length} notes`;
    return {
      result: { level: "ok", text: `The notes folder ${root} has ${count}.` },
      repo: opened.value,
    };
  }
  const [text = "", ...details] = opened.error.split("\n");
  const notAFolder = text === `The configuration repo ${located.value.root} is not a folder.`;
  const fixes = sourceFixes(located.value, { notAFolder, files });
  return { result: { level: "fail", text, details, fixes }, repo: undefined };
}
