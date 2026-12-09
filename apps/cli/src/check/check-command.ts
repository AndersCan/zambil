import type { Command, CommandRunOptions, ExitCode } from "../command.ts";
import { harnessOf, parseHarnessId } from "../harness.ts";
import { harnessOption, harnessOptionHelp, parseCommandArgs } from "../parse-command-args.ts";
import { checkHookNames } from "./check-hook-names.ts";
import { checkNoteWidgets } from "./check-note-widgets.ts";
import { checkRepo } from "@zambil/core/check-repo";
import { firstNoteHint } from "../save/first-note-hint.ts";
import type { NoteProblem } from "@zambil/core/note-problem";
import { openRepo } from "../open-repo.ts";
import { repoOptionHelp } from "../parse-command-args.ts";
import { sharedOptions } from "../parse-command-args.ts";
const checkOptions = {
  ...sharedOptions,
  ...harnessOption,
} as const;

interface CountOptions {
  noun: string;
}

function count(amount: number, options: CountOptions): string {
  return amount === 1 ? `1 ${options.noun}` : `${amount} ${options.noun}s`;
}

interface SummaryOptions {
  noteCount: number;
}

function summarize(problems: NoteProblem[], options: SummaryOptions): string {
  const notes = count(options.noteCount, { noun: "note" });
  if (problems.length === 0) return `${notes}, no problems.`;
  const errors = problems.filter((problem) => problem.severity === "error").length;
  const errorText = count(errors, { noun: "error" });
  const warningText = count(problems.length - errors, { noun: "warning" });
  return `${errorText} and ${warningText} in ${notes}.`;
}

function byPath(first: NoteProblem, second: NoteProblem): number {
  if (first.path === second.path) return 0;
  return first.path < second.path ? -1 : 1;
}

function runCheck(options: CommandRunOptions): ExitCode {
  const { output } = options;
  const parsed = parseCommandArgs({ args: options.args, options: checkOptions });
  if (!parsed.ok) {
    output.error(`${parsed.error}\n${checkCommand.usage}\n`);
    return 2;
  }
  const harnessId = parseHarnessId(parsed.value.values.harness);
  if (!harnessId.ok) {
    output.error(`${harnessId.error}\n${checkCommand.usage}\n`);
    return 2;
  }
  const repo = openRepo({ flag: parsed.value.values.repo, config: options.config });
  if (!repo.ok) {
    output.error(`${repo.error}\n`);
    return 2;
  }
  const hookProblems = checkHookNames(repo.value.notes, harnessOf(harnessId.value));
  const widgetProblems = checkNoteWidgets(repo.value.notes, { root: repo.value.root });
  const problems = [...checkRepo(repo.value), ...hookProblems, ...widgetProblems].toSorted(byPath);
  for (const problem of problems) {
    output.write(`${problem.path}: ${problem.severity}: ${problem.message}\n`);
  }
  output.write(`${summarize(problems, { noteCount: repo.value.notes.length })}\n`);
  const isEmpty = repo.value.notes.length === 0 && problems.length === 0;
  if (isEmpty) {
    const hint = firstNoteHint({ root: repo.value.root, repoFlag: parsed.value.values.repo });
    output.write(`${hint}\n`);
  }
  const hasErrors = problems.some((problem) => problem.severity === "error");
  return hasErrors ? 1 : 0;
}

/**
 * `zambil check`: every problem in the repo, such as duplicate names, and each hook name that zambil
 * never answers. Exits with 1 when one is an error.
 */
export const checkCommand: Command = {
  summary: "Report invalid notes and hook names that zambil never answers.",
  details:
    "It prints one line for each problem, with the path of the note. An error, such as two notes with the same name, sets the exit code to 1. A warning does not.",
  usage: "Usage: zambil check [--repo <path>] [--harness claude-code|opencode]",
  options: [repoOptionHelp, harnessOptionHelp],
  run: runCheck,
};
