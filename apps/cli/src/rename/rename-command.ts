import type { Command, CommandRunOptions, ExitCode } from "../command.ts";
import { parseCommandArgs, repoOptionHelp, sharedOptions } from "../parse-command-args.ts";
import { checkSearchFiles } from "@zambil/embed/check-search-files";
import { indexHint } from "../index/index-hint.ts";
import { join } from "node:path";
import { openRepo } from "../open-repo.ts";
import { readFileSync } from "node:fs";
import { renameNote } from "./rename-note.ts";
import { repoFiles } from "@zambil/core/repo-files";
import { filesOf } from "@zambil/core/load-repo";

function unsafeReadBytes(absolutePath: string): Buffer | undefined {
  try {
    return readFileSync(absolutePath);
  } catch {
    return undefined;
  }
}

export function isValidUtf8(bytes: Buffer): boolean {
  try {
    new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

async function runRename(options: CommandRunOptions): Promise<ExitCode> {
  const { output } = options;
  const parsed = parseCommandArgs({
    args: options.args,
    options: sharedOptions,
    allowPositionals: true,
  });
  if (!parsed.ok) {
    output.error(`${parsed.error}\n${renameCommand.usage}\n`);
    return 2;
  }
  const [name, newName] = parsed.value.positionals;
  const takesTwoNames = parsed.value.positionals.length === 2 && name !== undefined;
  if (!takesTwoNames || newName === undefined) {
    output.error(`zambil rename needs a note name and a new name.\n${renameCommand.usage}\n`);
    return 2;
  }
  const flag = parsed.value.values.repo;
  const repo = openRepo({ flag, config: options.config, files: options.files });
  if (!repo.ok) {
    output.error(`${repo.error}\n`);
    return 2;
  }
  const root = repo.value.root;
  const files = filesOf(repo.value);
  const renamed = renameNote(repo.value, {
    name,
    newName,
    read: (path) => {
      const text = files.io.readText(join(root, path));
      return text.ok ? text.value : undefined;
    },
    isUtf8: (path) => {
      const bytes = unsafeReadBytes(join(root, path));
      return bytes !== undefined && isValidUtf8(bytes);
    },
    files: repoFiles(root, files),
  });
  if (!renamed.ok) {
    output.error(`${renamed.error}\n`);
    return 1;
  }
  const count = renamed.value.updatedNotes;
  const noteWord = count === 1 ? "note" : "notes";
  output.write(`Renamed ${name} to ${newName}. Updated links in ${count} ${noteWord}.\n`);

  const reloaded = openRepo({ flag, config: options.config, files: options.files });
  if (reloaded.ok) {
    const files = await checkSearchFiles(reloaded.value, {
      environment: options.config.environment,
    });
    if (files.unindexed > 0) {
      output.write(`Run \`${indexHint(flag)}\` to update the search index.\n`);
    }
  }
  return 0;
}

/** `zambil rename <name> <new-name>`: renames a note and rewrites the links to it in every note. */
export const renameCommand: Command = {
  summary: "Rename a note and update the links to it in every note.",
  details:
    "It renames the note file, then rewrites each [[link]] and ![[embed]] to the note. A name that is already used, or that is not a valid name, is refused, and nothing is changed.",
  usage: "Usage: zambil rename [--repo <path>] <name> <new-name>",
  options: [repoOptionHelp],
  run: runRename,
};
