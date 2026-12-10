import { type HarnessId, harnessOf, isOpenCode, settingsPath } from "../harness.ts";
import type { CheckResult } from "./check-result.ts";
import type { CliConfig } from "../config.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { existsSync } from "node:fs";
import type { Harness } from "@zambil/core/harness";
import { hooksToInstall } from "../hook-engine/hooks-to-install.ts";
import { installHookCommand } from "../install/install-hook-command.ts";
import { isAbsolute } from "node:path";
import { parseHookCommand } from "./parse-hook-command.ts";
import { pluginProblems } from "./check-plugin.ts";
import { readSettings } from "../install/settings-file.ts";
import { zambilCommand } from "./zambil-command.ts";
/** What the hooks must match: the repo and `zambil` on the `PATH`, when they are known. */
export interface CheckHooksOptions {
  config: CliConfig;
  repo: ConfigurationRepo | undefined;
  zambilPath: string | undefined;
  repoFlag: string | undefined;
  /** The harness whose hooks are checked. */
  harnessId: HarnessId;
}

interface EventProblemsOptions {
  repo: ConfigurationRepo;
  harness: Harness;
}

/** The hooks that install would add or remove now, for example after a note names a new hook. */
function eventProblems(events: string[], options: EventProblemsOptions): string[] {
  const { repo, harness } = options;
  const expected: string[] = hooksToInstall(repo.notes, harness);
  const problems: string[] = [];
  for (const name of expected) {
    if (events.includes(name)) continue;
    const naming = repo.notes.find((note) => note.hooks.includes(name));
    const reason =
      naming === undefined ? "zambil install adds it" : `the note ${naming.path} names it`;
    problems.push(`${name} has no zambil hook, but ${reason}.`);
  }
  for (const hook of events) {
    if (expected.includes(hook)) continue;
    problems.push(`zambil hook runs at ${hook}, but zambil install no longer adds it there.`);
  }
  return problems;
}

interface CommandProblemsOptions {
  repo: ConfigurationRepo | undefined;
  expected: string | undefined;
}

/** Why one installed command line does not work, or differs from the one that install writes now. */
function commandProblems(command: string, options: CommandProblemsOptions): string[] {
  const { repo, expected } = options;
  if (command === expected) return [];
  const { zambilPath, repoRoot } = parseHookCommand(command);
  const problems: string[] = [];
  const isMissingZambil =
    zambilPath !== undefined && isAbsolute(zambilPath) && !existsSync(zambilPath);
  if (isMissingZambil) problems.push(`The hooks run ${zambilPath}, which does not exist.`);
  if (repoRoot === undefined) {
    problems.push("The hooks run zambil hook without --repo, the way an older zambil wrote them.");
  } else if (!existsSync(repoRoot)) {
    problems.push(`The hooks read the notes folder ${repoRoot}, which does not exist.`);
  } else if (repo !== undefined && repoRoot !== repo.root) {
    problems.push(`The hooks read the notes folder ${repoRoot}, but zambil now uses ${repo.root}.`);
  }
  if (problems.length > 0 || expected === undefined) return problems;
  return [
    "The hooks run another command than zambil install writes now, for example for another Node.",
    `Now: ${command}`,
    `Install writes: ${expected}`,
  ];
}

function expectedCommand(options: CheckHooksOptions, id: HarnessId): Promise<string | undefined> {
  const { repo, zambilPath, config } = options;
  if (repo === undefined || zambilPath === undefined) return Promise.resolve(undefined);
  return installHookCommand(repo.root, { config, zambilPath, harness: id });
}

/** The command that fixes the hooks of a harness: `zambil install`, or `zambil install --harness opencode`. */
function installFix(options: CheckHooksOptions, id: HarnessId): string {
  const flag = id === "opencode" ? " --harness opencode" : "";
  return zambilCommand(`install${flag}`, options);
}

/** Whether the zambil hooks in the harness settings point at paths that exist and match what install writes now. */
export async function checkHooks(options: CheckHooksOptions): Promise<CheckResult> {
  const { config, repo } = options;
  const id = options.harnessId;
  const adapter = harnessOf(id);
  const path = settingsPath(config, id);
  const install = installFix(options, id);
  const settings = await readSettings(path);
  const hooks = settings.ok ? adapter.report(settings.value) : settings;
  if (!hooks.ok) {
    return {
      level: "fail",
      text: `zambil cannot read the ${adapter.name} settings ${path}: ${hooks.error}.`,
    };
  }
  const events = Object.keys(hooks.value);
  if (events.length === 0) {
    const text = `${path} has no zambil hook, so no note reaches ${adapter.name}.`;
    const plugin = isOpenCode(id) ? await pluginProblems(config) : { problems: [], fixes: [] };
    if (plugin.problems.length > 0) {
      return { level: "fail", text, details: plugin.problems, fixes: [...plugin.fixes, install] };
    }
    return { level: "fail", text, fixes: [install] };
  }
  const expected = await expectedCommand(options, id);
  const problems = new Set(
    repo === undefined ? [] : eventProblems(events, { repo, harness: adapter }),
  );
  for (const command of new Set(Object.values(hooks.value).flat())) {
    for (const problem of commandProblems(command, { repo, expected })) problems.add(problem);
  }
  const pluginFixes: string[] = [];
  const pluginIssues: string[] = [];
  if (id === "opencode") {
    const plugin = await pluginProblems(config);
    pluginIssues.push(...plugin.problems);
    pluginFixes.push(...plugin.fixes);
  }
  const eventText = events.join(", ");
  if (problems.size > 0) {
    return {
      level: "fail",
      text: `The zambil hooks for ${adapter.name} in ${path} do not match what zambil install writes now.`,
      details: [...problems, ...pluginIssues],
      fixes: [...pluginFixes, install],
    };
  }
  if (pluginIssues.length > 0) {
    return {
      level: "fail",
      text: `The zambil hooks for ${adapter.name} in ${path} are the ones zambil install writes, but the plugin cannot run them.`,
      details: pluginIssues,
      fixes: [...pluginFixes, install],
    };
  }
  if (repo === undefined || options.zambilPath === undefined) {
    return {
      level: "skip",
      text: `The zambil hooks in ${path} run at ${eventText}. zambil cannot compare them with what install writes until the problems above are fixed.`,
    };
  }
  return { level: "ok", text: `${adapter.name} hooks for ${eventText} are wired in ${path}.` };
}
