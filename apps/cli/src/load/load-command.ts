import type { Command, CommandRunOptions, ExitCode } from "../command.ts";
import { appendUsage, usageLogPath } from "../usage/usage-log.ts";
import { loadUsage } from "../usage/load-usage.ts";
import { loadWording } from "./load-wording.ts";
import { openRepo } from "../open-repo.ts";
import { parseCommandArgs } from "../parse-command-args.ts";
import { renderNote } from "@zambil/core/render-note";
import { repoOptionHelp } from "../parse-command-args.ts";
import { sharedOptions } from "../parse-command-args.ts";

const loadOptions = { ...sharedOptions, expired: { type: "boolean" } } as const;

/**
 * Prints the note, then logs a load whose content was shown. A log that cannot be written is left
 * silent: the agent reads standard error, and the note did reach it.
 */
async function runLoad(options: CommandRunOptions): Promise<ExitCode> {
  const { output } = options;
  const parsed = parseCommandArgs({
    args: options.args,
    options: loadOptions,
    allowPositionals: true,
  });
  if (!parsed.ok) {
    output.error(`${parsed.error}\n${loadCommand.usage}\n`);
    return 2;
  }
  const { values, positionals } = parsed.value;
  const [target] = positionals;
  if (target === undefined || positionals.length > 1) {
    output.error(`Name one note.\n${loadCommand.usage}\n`);
    return 2;
  }
  const repo = openRepo({ flag: values.repo, config: options.config, files: options.files });
  if (!repo.ok) {
    output.error(`${repo.error}\n`);
    return 2;
  }
  const wording = loadWording({ repo: values.repo === undefined ? undefined : repo.value.root });
  const expired = values.expired === true ? "show" : "warn";
  const rendered = renderNote(repo.value, { target, now: options.now, wording, expired });
  output.write(`${rendered.text}\n`);
  const entry =
    rendered.status === "shown" ? loadUsage(repo.value, { target, now: options.now }) : undefined;
  if (entry !== undefined) {
    await appendUsage(usageLogPath(options.config.environment), { entries: [entry] });
  }
  return rendered.status === "unresolved" ? 1 : 0;
}

/** `zambil load <name>`: the content of a note, with its embeds and links filled in. */
export const loadCommand: Command = {
  summary: "Print the content of a note, skill or agent, or how to run a script.",
  usage: "Usage: zambil load <name>[#heading|#^block] [--expired] [--repo <path>]",
  details: [
    "A skill prints its SKILL.md and its folder, and an agent its instructions. A script prints what it does and how to run it, never its source.",
    "An expired note prints a warning in place of its content.",
    "A name that no note has or that more than one note has, or a missing heading or block, sets the exit code to 1.",
  ].join("\n"),
  options: [
    { flag: "--expired", text: "Print the content of an expired note anyway." },
    repoOptionHelp,
  ],
  run: runLoad,
};
