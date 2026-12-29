import type { Command, CommandRunOptions, ExitCode } from "../command.ts";
import { noteProperties } from "@zambil/core/note-properties";
import { openRepo } from "../open-repo.ts";
import { parseCommandArgs } from "../parse-command-args.ts";
import { repoOptionHelp } from "../parse-command-args.ts";
import { sharedOptions } from "../parse-command-args.ts";

/** `zambil properties <name>`: the properties of a note as JSON, with each value link filled in. */
function runProperties(options: CommandRunOptions): ExitCode {
  const { output } = options;
  const parsed = parseCommandArgs({
    args: options.args,
    options: sharedOptions,
    allowPositionals: true,
  });
  if (!parsed.ok) {
    output.error(`${parsed.error}\n${propertiesCommand.usage}\n`);
    return 2;
  }
  const { values, positionals } = parsed.value;
  const [name] = positionals;
  if (name === undefined || positionals.length > 1) {
    output.error(`Name one note.\n${propertiesCommand.usage}\n`);
    return 2;
  }
  const repo = openRepo({ flag: values.repo, config: options.config, files: options.files });
  if (!repo.ok) {
    output.error(`${repo.error}\n`);
    return 2;
  }
  const properties = noteProperties(repo.value, { name, now: options.now });
  if (!properties.ok) {
    const message = properties.error.join("\n");
    output.error(`${message}\n`);
    return 1;
  }
  const json = JSON.stringify(properties.value, undefined, 2);
  output.write(`${json}\n`);
  return 0;
}

/** `zambil properties <name>`: a note's properties as JSON, with each value link filled in. */
export const propertiesCommand: Command = {
  summary: "Print the properties of a note as JSON, with each value link filled in.",
  usage: "Usage: zambil properties <name> [--repo <path>]",
  details:
    "A value link that cannot be filled in, an expired note, or a name that no note has sets the exit code to 1.",
  options: [repoOptionHelp],
  run: runProperties,
};
