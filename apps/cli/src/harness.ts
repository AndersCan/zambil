// The only file in apps/cli that names a harness. Every other file takes the harness from here.
import type { Harness, HarnessEnvironment } from "@zambil/core/harness";
import { left, right } from "@zambil/core/either";
import { claudeCodeHarness } from "@zambil/claude-code/harness";
import type { CliConfig } from "./config.ts";
import type { Either } from "@zambil/core/either";
import { opencodeHarness } from "@zambil/opencode/harness";
import { piHarness } from "@zambil/pi/harness";

/** The harnesses that zambil connects. The first one is the default. */
export const harnesses: readonly Harness[] = [claudeCodeHarness, opencodeHarness, piHarness];

/** The harness that the commands use without `--harness`. */
export const harness: Harness = claudeCodeHarness;

/** The `--harness` value of each harness. */
const harnessIds: readonly string[] = harnesses.map((each) => each.id);

const idChoices = harnessIds.join("|");

/** `--harness` in a usage line, with every harness that it takes. */
export const harnessUsage = `[--harness ${idChoices}]`;

/** The `--harness` value of a harness, with `(default)` after the default one. */
function describeId(adapter: Harness): string {
  return adapter === harness ? `${adapter.id} (default)` : adapter.id;
}

const describedIds = harnesses.map((each) => describeId(each));

const describedChoices = describedIds.join(" or ");

/** The help text of `--harness`. */
export const harnessHelp = `The harness: ${describedChoices}.`;

const idNames = harnessIds.join(" or ");

/** Reads `--harness`. Without it, the harness is the default one. */
export function parseHarness(value: string | undefined): Either<string, Harness> {
  if (value === undefined) return right(harness);
  const found = harnesses.find((each) => each.id === value);
  if (found === undefined) return left(`--harness takes ${idNames}, not "${value}".`);
  return right(found);
}

/** The `--harness` flag that picks a harness, with a space before it. Empty for the default harness. */
export function harnessFlag(adapter: Harness): string {
  return adapter === harness ? "" : ` --harness ${adapter.id}`;
}

/** What a harness reads to find its files. */
export function harnessEnvironment(config: CliConfig): HarnessEnvironment {
  const { home, configHome } = config.environment;
  const variables = config.variables ?? {};
  return configHome === undefined ? { home, variables } : { home, configHome, variables };
}

/** The settings file of a harness, where its hooks go. */
export function settingsPath(config: CliConfig, adapter: Harness = harness): string {
  return adapter.settingsPath(harnessEnvironment(config));
}
