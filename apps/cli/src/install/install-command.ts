import type { Command, CommandRunOptions, ExitCode } from "../command.ts";
import { harnessOf, parseHarnessId } from "../harness.ts";
import { harnessOption, harnessOptionHelp, sharedOptions } from "../parse-command-args.ts";
import { findOnPath } from "./find-on-path.ts";
import { linkHint } from "./link-hint.ts";
import { openRepo } from "../open-repo.ts";
import { parseCommandArgs } from "../parse-command-args.ts";
import { rememberRepo } from "../user-config/remember-repo.ts";
import { repoOptionHelp } from "../parse-command-args.ts";
import { reportProblems } from "./report-problems.ts";
import { setUpHarness } from "./set-up-harness.ts";

const installOptions = {
  ...sharedOptions,
  ...harnessOption,
  offline: { type: "boolean" },
} as const;

async function runInstall(options: CommandRunOptions): Promise<ExitCode> {
  const { output, config } = options;
  const parsed = parseCommandArgs({ args: options.args, options: installOptions });
  if (!parsed.ok) {
    output.error(`${parsed.error}\n${installCommand.usage}\n`);
    return 2;
  }
  const harnessId = parseHarnessId(parsed.value.values.harness);
  if (!harnessId.ok) {
    output.error(`${harnessId.error}\n${installCommand.usage}\n`);
    return 2;
  }
  const harness = harnessOf(harnessId.value);
  const flag = parsed.value.values.repo;
  const repo = openRepo({ flag, config });
  if (!repo.ok) {
    output.error(`${repo.error}\n`);
    return 2;
  }
  const zambilPath = findOnPath("zambil", { searchPath: config.searchPath ?? [] });
  if (zambilPath === undefined) {
    output.error(`${linkHint({ command: "zambil install" })}\n`);
    return 2;
  }
  const network = parsed.value.values.offline === true ? "offline" : "online";
  const setUp = await setUpHarness(repo.value, {
    zambilPath,
    network,
    harness: harnessId.value,
    run: options,
  });
  if (!setUp.ok) {
    output.error(`${setUp.error}\n`);
    return 1;
  }
  const remembered =
    flag === undefined ? "unchanged" : await rememberRepo(repo.value.root, { config, output });
  const level = reportProblems(repo.value, { output });
  output.write(
    `Start a new ${harness.name} session to load the hooks. Run zambil install again after a note names a new hook, or after you change the version of Node.\n`,
  );
  const hasFailed = level === "errors" || remembered === "failed";
  return hasFailed ? 1 : 0;
}

/** `zambil install`: adds the hooks that the notes name to the harness settings. */
export const installCommand: Command = {
  summary: `Install the hooks that your notes name in ${harness.name}.`,
  usage: "Usage: zambil install [--repo <path>] [--offline] [--harness claude-code|opencode]",
  details: [
    "It adds `zambil hook` at `session-start`, `prompt` and `subagent-start`, and removes it from every other hook. It always adds `prompt`, which is silent when no note matches the prompt. It keeps every other setting and hook.",
    "With `--harness opencode`, it writes the OpenCode plugin `plugins/zambil.ts` and the hooks in `zambil.json`, in the OpenCode config folder. It never overwrites a plugin that zambil did not write.",
    "It indexes the notes, which downloads the model the first time.",
    "It reports the problems that `zambil check` finds, and exits with 1 for an error.",
    "It also removes the zambil-save skill of an earlier version, unless someone edited it.",
    "It never changes a note. Run it again after a note names a new hook. `zambil uninstall` removes it.",
  ].join("\n"),
  options: [
    {
      ...repoOptionHelp,
      text: `${repoOptionHelp.text} With it, zambil saves the folder in that file.`,
    },
    { flag: "--offline", text: "Skip the model download." },
    harnessOptionHelp,
  ],
  run: runInstall,
};
