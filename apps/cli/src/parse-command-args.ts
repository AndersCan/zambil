import { left, right } from "@zambil/core/either";
import { argumentProblem } from "./argument-problem.ts";
import { harnessHelp } from "./harness.ts";
import type { Either } from "@zambil/core/either";
import type { OptionHelp } from "./command.ts";
import { parseArgs } from "node:util";
import type { ParseArgsConfig } from "node:util";
import { describeError } from "@zambil/core/describe-error";

/** The options that every command takes: `--repo <path>` and `--help`. */
export const sharedOptions = {
  repo: { type: "string" },
  help: { type: "boolean", short: "h" },
} as const;

/** The help line of `--repo`, for each command that reads the repo. */
export const repoOptionHelp: OptionHelp = {
  flag: "--repo <path>",
  text: "The folder of your configuration repo. Without it, zambil reads ZAMBIL_REPO, then its configuration file.",
};

/** The option that picks the harness. Without it, a command uses the default harness. */
export const harnessOption = { harness: { type: "string" } } as const;

/** The help line of `--harness`, for each command that takes it. */
export const harnessOptionHelp: OptionHelp = {
  flag: "--harness <name>",
  text: harnessHelp,
};

type ParsedArgs<Config extends ParseArgsConfig> = ReturnType<typeof parseArgs<Config>>;

function unsafeParseArgs<Config extends ParseArgsConfig>(config: Config): ParsedArgs<Config> {
  return parseArgs(config);
}

/** Parses a command's arguments strictly. An unknown option or a missing value is a usage message in plain words. */
export function parseCommandArgs<Config extends ParseArgsConfig>(
  config: Config,
): Either<string, ParsedArgs<Config>> {
  try {
    return right(unsafeParseArgs(config));
  } catch (error: unknown) {
    const message = describeError(error);
    return left(argumentProblem(config) ?? message);
  }
}
