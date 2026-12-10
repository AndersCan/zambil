import type { CheckLevel, CheckResult } from "./check-result.ts";
import type { Command, CommandRunOptions, ExitCode } from "../command.ts";
import { harness, harnessEnvironment, harnesses, settingsPath } from "../harness.ts";
import { parseCommandArgs, repoOptionHelp, sharedOptions } from "../parse-command-args.ts";
import { checkHooks } from "./check-hooks.ts";
import { checkNode } from "./check-node.ts";
import { checkNotes } from "./check-notes.ts";
import { checkNotesFolder } from "./check-notes-folder.ts";
import { checkSimilar } from "./check-similar.ts";
import { checkUserConfig } from "./check-user-config.ts";
import { checkZambilLink } from "./check-zambil-link.ts";
import type { CliConfig } from "../config.ts";
import type { Harness } from "@zambil/core/harness";
import { existsSync } from "node:fs";
import { findOnPath } from "../install/find-on-path.ts";
import { readSettings } from "../install/settings-file.ts";

/** The Node version that runs zambil, such as `24.3.0`. Tests pass their own. */
export interface RunChecksOptions {
  repoFlag: string | undefined;
  nodeVersion: string;
}

function needsRepo(name: string): CheckResult {
  return { level: "skip", text: `${name}: needs the notes folder.` };
}

/** Every check in the order that a setup depends on them. Each later check reuses what an earlier one found. */
export async function runChecks(
  config: CliConfig,
  options: RunChecksOptions,
): Promise<CheckResult[]> {
  const { repoFlag } = options;
  const zambilPath = findOnPath("zambil", { searchPath: config.searchPath ?? [] });
  const folder = checkNotesFolder(config, { repoFlag });
  const { repo } = folder;
  const notes = repo === undefined ? needsRepo("zambil check") : checkNotes(repo, { repoFlag });
  const similarCheck =
    repo === undefined
      ? Promise.resolve(needsRepo("Similar notes"))
      : checkSimilar(repo, { environment: config.environment, repoFlag });
  const checked = await checkedHarnesses(config);
  const [link, hooks, similar] = await Promise.all([
    checkZambilLink(zambilPath, {
      searchPath: config.searchPath ?? [],
      home: config.environment.home,
    }),
    Promise.all(
      checked.map((each) => checkHooks({ config, repo, zambilPath, repoFlag, harness: each })),
    ),
    similarCheck,
  ]);
  return [
    checkNode(options.nodeVersion),
    link,
    checkUserConfig(config, { repoFlag }),
    folder.result,
    notes,
    ...hooks,
    similar,
  ];
}

function unsafeExists(path: string): boolean {
  return existsSync(path);
}

/** The CLI config, and the function that tells whether a path exists. */
interface HarnessInstalledOptions {
  config: CliConfig;
  exists?: (path: string) => boolean;
}

/** Whether a harness is set up: one of its files exists, zambil's own settings file exists, or its settings hold a zambil hook. */
async function harnessInstalled(
  adapter: Harness,
  options: HarnessInstalledOptions,
): Promise<boolean> {
  const { config } = options;
  const exists = options.exists ?? unsafeExists;
  const files = adapter.files(harnessEnvironment(config));
  if (files.some((file) => exists(file.path))) return true;
  const path = settingsPath(config, adapter);
  // zambil's own settings file exists only after an install, so it is enough to look for it.
  if (adapter.ownsSettingsFile) return exists(path);
  // A settings file that cannot be read counts as installed, so its check reports why.
  const settings = await readSettings(path);
  if (!settings.ok) return true;
  const hooks = adapter.report(settings.value);
  return !hooks.ok || Object.keys(hooks.value).length > 0;
}

/**
 * The harnesses that the hook checks cover, in the order of `harnesses`: each one that is installed,
 * and the default harness when no harness is installed, so that its check says it is not set up.
 */
async function checkedHarnesses(config: CliConfig): Promise<Harness[]> {
  const installed = await Promise.all(harnesses.map((each) => harnessInstalled(each, { config })));
  const anyInstalled = installed.some((each) => each);
  return harnesses.filter(
    (each, index) => installed[index] || (each.id === harness.id && !anyInstalled),
  );
}

const labelWidth = 6;
const indent = " ".repeat(labelWidth);

function formatResult(result: CheckResult): string[] {
  const label = result.level.padEnd(labelWidth);
  const lines = [`${label}${result.text}`];
  for (const detail of result.details ?? []) lines.push(`${indent}${detail}`);
  for (const fix of result.fixes ?? []) lines.push(`${indent}Fix: ${fix}`);
  return lines;
}

interface CountOptions {
  level: CheckLevel;
}

function countLevel(results: CheckResult[], options: CountOptions): number {
  return results.filter((result) => result.level === options.level).length;
}

function summary(results: CheckResult[]): string {
  const fails = countLevel(results, { level: "fail" });
  const warns = countLevel(results, { level: "warn" });
  if (fails === 1) {
    return "1 problem to fix. Follow the lines under it, then run zambil doctor again.";
  }
  if (fails > 1) {
    return `${fails} problems to fix. Fix them from the top down, because a later problem can come from an earlier one. Then run zambil doctor again.`;
  }
  if (warns > 0) {
    const warnings = warns === 1 ? "1 warning" : `${warns} warnings`;
    return `Nothing to fix, but read the ${warnings} above.`;
  }
  return "Nothing to fix.";
}

/** The report that `zambil doctor` prints, one check per line, and the summary. */
export function formatReport(results: CheckResult[]): string {
  const lines = ["zambil doctor checks your setup. It changes nothing.", ""];
  for (const result of results) lines.push(...formatResult(result));
  lines.push("", summary(results), "");
  return lines.join("\n");
}

async function runDoctor(options: CommandRunOptions): Promise<ExitCode> {
  const { output } = options;
  const parsed = parseCommandArgs({ args: options.args, options: sharedOptions });
  if (!parsed.ok) {
    output.error(`${parsed.error}\n${doctorCommand.usage}\n`);
    return 2;
  }
  const repoFlag = parsed.value.values.repo;
  if (repoFlag?.trim() === "") {
    output.error(`--repo needs the path of a folder, but it is empty.\n${doctorCommand.usage}\n`);
    return 2;
  }
  const results = await runChecks(options.config, { repoFlag, nodeVersion: process.versions.node });
  output.write(formatReport(results));
  return results.some((result) => result.level === "fail") ? 1 : 0;
}

/** `zambil doctor`: reports the state of the whole setup and the command that fixes each problem. */
export const doctorCommand: Command = {
  summary: "Check the whole setup and print the command that fixes each problem.",
  usage: "Usage: zambil doctor [--repo <path>]",
  options: [repoOptionHelp],
  details: [
    "It checks Node, zambil on your PATH, the user config file, the notes folder and the notes, the hooks of each harness that zambil is installed in, with their files, and the model and the index for similar notes.",
    "It compares the hooks with what zambil install writes now, so it finds a note that names a new hook, or a notes folder or an install that moved.",
    "It changes nothing and needs no network. It exits with 1 when something needs a fix.",
  ].join("\n"),
  run: runDoctor,
};
