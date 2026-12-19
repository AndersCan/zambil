import type { Command, CommandRunOptions, ExitCode } from "../command.ts";
import { parseCommandArgs, repoOptionHelp, sharedOptions } from "../parse-command-args.ts";
import { findSimilarNotes } from "../hook-engine/similar/find-similar-notes.ts";
import { formatPreview } from "./format-preview.ts";
import { indexHint } from "../index/index-hint.ts";
import { openRepo } from "../open-repo.ts";
import path from "node:path";
import { runPreview } from "./run-preview.ts";
import { statSync } from "node:fs";

const usage = "Usage: zambil preview [--repo <path>] [--cwd <folder>] [--] <prompt>...";
const emptyPromptLine =
  'zambil preview: Give a prompt, for example: zambil preview "fix the deploy script".';

const previewOptions = {
  ...sharedOptions,
  cwd: { type: "string" },
} as const;

/** Whether the path names an existing folder. Any error, such as a missing path, means no. */
function unsafeIsFolder(folder: string): boolean {
  try {
    return statSync(folder).isDirectory();
  } catch {
    return false;
  }
}

function clock(): number {
  return performance.now();
}

/**
 * Runs `zambil preview`: prints what `zambil hook` would add at a new session's first prompt, and how
 * long it took, and writes no session file. Exit 2 for a usage or repo error, with the message on
 * standard error. The folder is `--cwd` resolved against the working folder, so `--cwd ""` is that folder.
 */
export async function runPreviewCommand(options: CommandRunOptions): Promise<ExitCode> {
  const { output, config } = options;
  const isFolder = options.isFolder ?? unsafeIsFolder;
  const parsed = parseCommandArgs({
    args: options.args,
    options: previewOptions,
    allowPositionals: true,
  });
  if (!parsed.ok) {
    output.error(`zambil preview: ${parsed.error}\n${usage}\n`);
    return 2;
  }
  const prompt = parsed.value.positionals.join(" ");
  if (prompt.trim() === "") {
    output.error(`${emptyPromptLine}\n${usage}\n`);
    return 2;
  }
  const flag = parsed.value.values.repo;
  const folder = path.resolve(config.environment.workingFolder, parsed.value.values.cwd ?? "");
  if (!isFolder(folder)) {
    output.error(`zambil preview: ${folder} is not a folder.\n${usage}\n`);
    return 2;
  }
  /** `performance.now()` counts from process start, so the time includes start-up, as in each hook call. */
  const startMs = 0;
  const repo = openRepo({ flag, config, files: options.files });
  if (!repo.ok) {
    output.error(`zambil preview: ${repo.error}\n`);
    return 2;
  }
  const result = await runPreview(repo.value, {
    prompt,
    folder,
    now: options.now,
    environment: config.environment,
    indexCommand: indexHint(flag),
    clock,
    startMs,
    findSimilar: findSimilarNotes,
    placeFiles: options.placeFiles,
  });
  for (const problem of result.problems) {
    output.error(`zambil preview: ${problem}\n`);
  }
  output.write(formatPreview(result.preview));
  return 0;
}

/** `zambil preview`: a user command, registered in commands.ts as `preview`. */
export const previewCommand: Command = {
  summary: "Show what zambil adds to the context for a prompt, and how long it takes.",
  usage,
  options: [
    repoOptionHelp,
    {
      flag: "--cwd <folder>",
      text: "The folder where the agent works, for notes with projects or paths. Without it, the current folder.",
    },
  ],
  run: runPreviewCommand,
};
