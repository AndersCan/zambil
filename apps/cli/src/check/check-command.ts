import type { Command, CommandRunOptions, ExitCode, OptionHelp } from "../command.ts";
import type { Harness } from "@zambil/core/harness";
import { duplicateProblems, findDuplicatePairs } from "./find-duplicate-pairs.ts";
import { harnessUsage, parseHarness, settingsPath } from "../harness.ts";
import { harnessOption, harnessOptionHelp, parseCommandArgs } from "../parse-command-args.ts";
import type { CliConfig } from "../config.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { checkHookNames } from "./check-hook-names.ts";
import { checkHooks } from "../doctor/check-hooks.ts";
import { findOnPath } from "../path/find-on-path.ts";
import { checkNoteValues } from "./check-note-values.ts";
import { checkNoteWidgets } from "./check-note-widgets.ts";
import { checkRepo } from "@zambil/core/check-repo";
import { filesOf } from "@zambil/core/load-repo";
import { firstNoteHint } from "../save/first-note-hint.ts";
import type { NoteProblem } from "@zambil/core/note-problem";
import { openDuplicateSearch } from "../save/find-duplicate-notes.ts";
import { openRepo } from "../open-repo.ts";
import { repoOptionHelp } from "../parse-command-args.ts";
import { sharedOptions } from "../parse-command-args.ts";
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

const duplicatesOptionHelp: OptionHelp = {
  flag: "--duplicates",
  text: "Also warn about pairs of notes with near-identical descriptions. It uses the model for similar notes, and does not download it.",
};

const checkOptions = {
  ...sharedOptions,
  ...harnessOption,
  duplicates: { type: "boolean" },
} as const;

const modelNoticeText =
  "The model for similar notes is not ready, so duplicates were not checked. Run `zambil index` first.";

/**
 * Warnings for a harness that shows no message when zambil's hooks cannot reach zambil: its settings,
 * its files, or the zambil command is missing or no longer matches what `zambil install` writes.
 */
interface HookWarningOptions {
  config: CliConfig;
  repo: ConfigurationRepo;
  repoFlag: string | undefined;
  harness: Harness;
}

async function hookWarnings(options: HookWarningOptions): Promise<NoteProblem[]> {
  const { config, repo, repoFlag, harness } = options;
  const zambilPath = findOnPath("zambil", { searchPath: config.searchPath ?? [] });
  const result = await checkHooks({ config, repo, zambilPath, repoFlag, harness });
  if (result.level !== "fail") return [];
  const path = settingsPath(config, harness);
  const messages = [result.text, ...(result.details ?? [])];
  return messages.map((message) => ({ severity: "warning", path, message }));
}

async function runCheck(options: CommandRunOptions): Promise<ExitCode> {
  const { output } = options;
  const parsed = parseCommandArgs({ args: options.args, options: checkOptions });
  if (!parsed.ok) {
    output.error(`${parsed.error}\n${checkCommand.usage}\n`);
    return 2;
  }
  const harness = parseHarness(parsed.value.values.harness);
  if (!harness.ok) {
    output.error(`${harness.error}\n${checkCommand.usage}\n`);
    return 2;
  }
  const repo = openRepo({
    flag: parsed.value.values.repo,
    config: options.config,
    files: options.files,
  });
  if (!repo.ok) {
    output.error(`${repo.error}\n`);
    return 2;
  }
  const hookProblems = checkHookNames(repo.value.notes, harness.value);
  const widgetProblems = checkNoteWidgets(repo.value.notes, {
    root: repo.value.root,
    readText: (path) => filesOf(repo.value).io.readText(path),
  });
  const valueProblems = checkNoteValues(repo.value, { now: options.now });
  // A harness that shows no message gets its hook warnings here, since no session start shows them.
  const reachProblems = harness.value.showsMessage
    ? []
    : await hookWarnings({
        config: options.config,
        repo: repo.value,
        repoFlag: parsed.value.values.repo,
        harness: harness.value,
      });
  const sorted = [
    ...checkRepo(repo.value),
    ...hookProblems,
    ...widgetProblems,
    ...valueProblems,
    ...reachProblems,
  ].toSorted(byPath);
  let duplicates: NoteProblem[] = [];
  let modelNotice: string | undefined;
  if (parsed.value.values.duplicates === true) {
    const search = await openDuplicateSearch({
      repo: repo.value,
      config: options.config,
      now: options.now,
    });
    if (search === undefined) {
      modelNotice = modelNoticeText;
    } else {
      const pairs = await findDuplicatePairs(repo.value, { score: search });
      duplicates = duplicateProblems(pairs);
    }
  }
  const problems = [...sorted, ...duplicates];
  for (const problem of problems) {
    output.write(`${problem.path}: ${problem.severity}: ${problem.message}\n`);
  }
  output.write(`${summarize(problems, { noteCount: repo.value.notes.length })}\n`);
  if (modelNotice !== undefined) output.write(`${modelNotice}\n`);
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
    "It prints one line for each problem, with the path of the note. An error, such as two notes with the same name, sets the exit code to 1. A warning does not. With --duplicates, it also warns about pairs of notes with near-identical descriptions.",
  usage: `Usage: zambil check [--repo <path>] ${harnessUsage} [--duplicates]`,
  options: [repoOptionHelp, harnessOptionHelp, duplicatesOptionHelp],
  run: runCheck,
};
