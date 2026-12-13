import { existsSync, lstatSync } from "node:fs";
import type { Harness, HarnessFile } from "@zambil/core/harness";
import type { CliConfig } from "../config.ts";
import { freeBackupName } from "./free-backup-name.ts";
import { harnessEnvironment } from "../harness.ts";
import { quoteArgument } from "@zambil/core/quote-argument";
import { readOptionalText } from "../install/text-file.ts";

/** Why a harness's files are not the ones that zambil install writes now, and the fixes that come before install. */
export interface HarnessFileCheck {
  problems: string[];
  fixes: string[];
  /** The noun of a file that the harness needs and that is gone, so the harness cannot run the hooks. */
  missingNoun?: string | undefined;
}

const none: HarnessFileCheck = { problems: [], fixes: [] };

/** Whether an entry holds the path. A dangling symlink counts, since a backup would overwrite the link. */
export function unsafeExists(path: string): boolean {
  return existsSync(path) || hasEntry(path);
}

/** Whether a directory entry sits at the path, even when a symlink's target is gone. */
function hasEntry(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

/** Where the check looks for a backup name that is free. */
export interface FileProblemsOptions {
  exists?: (path: string) => boolean;
}

interface FileProblemsInput {
  adapter: Harness;
  file: HarnessFile;
  options: FileProblemsOptions;
}

/** Why one file that a harness needs is not the one that zambil install writes now. Empty when it is. */
async function fileProblems(input: FileProblemsInput): Promise<HarnessFileCheck> {
  const { adapter, file, options } = input;
  const { name } = adapter;
  const { path, noun } = file;
  const exists = options.exists ?? unsafeExists;
  const text = await readOptionalText(path);
  if (!text.ok) {
    return { ...none, problems: [`The ${name} ${noun} ${path} cannot be read: ${text.error}.`] };
  }
  if (text.value === undefined) {
    return {
      ...none,
      problems: [`The ${name} ${noun} ${path} is missing, so ${name} runs no zambil hook.`],
      missingNoun: noun,
    };
  }
  if (!file.isZambils(text.value)) {
    const quoted = quoteArgument(path);
    const backup = quoteArgument(freeBackupName(path, { exists }));
    const keep = `mv ${quoted} ${backup}   # keep your ${noun} under another name`;
    return {
      problems: [`${path} is not a ${noun} that zambil wrote, so zambil does not run it.`],
      fixes: [keep],
    };
  }
  if (text.value !== file.text) {
    return {
      ...none,
      problems: [
        `The ${name} ${noun} ${path} differs from the one that zambil install writes now.`,
      ],
    };
  }
  return none;
}

/** The CLI config that says where the harness files are. */
export interface HarnessFileProblemsOptions {
  config: CliConfig;
}

/**
 * Why the files that a harness needs next to its settings, such as a plugin that runs the hooks, are
 * not the ones that zambil install writes now. Empty when they are.
 */
export async function harnessFileProblems(
  adapter: Harness,
  options: HarnessFileProblemsOptions,
): Promise<HarnessFileCheck> {
  const files = adapter.files(harnessEnvironment(options.config));
  const checks = await Promise.all(
    files.map((file) => fileProblems({ adapter, file, options: {} })),
  );
  return {
    problems: checks.flatMap((check) => check.problems),
    fixes: checks.flatMap((check) => check.fixes),
    missingNoun: checks.find((check) => check.missingNoun !== undefined)?.missingNoun,
  };
}
