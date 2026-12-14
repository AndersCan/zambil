import { harness, settingsPath } from "../harness.ts";
import type { Harness, HookName } from "@zambil/core/harness";
import { checkModel } from "@zambil/embed/check-search-files";
import type { CliConfig } from "../config.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { hooksToInstall } from "../hook-engine/hooks-to-install.ts";
import type { ModelState } from "@zambil/embed/check-search-files";
import { readSettings } from "../install/settings-file.ts";
import { searchTextsOf } from "@zambil/core/search-texts";
/** The startup config and the zambil hook that runs now, which is installed. */
export interface SessionProblemsOptions {
  config: CliConfig;
  hook: HookName;
  /** The harness whose settings are read. The default harness when none is given. */
  harness?: Harness;
  /** Reads the settings file. The real disk when not given. */
  readSettingsFile?: typeof readSettings;
  /** Checks the search model. The real check when not given. */
  checkModel?: typeof checkModel;
}

function needsModel(repo: ConfigurationRepo, options: SessionProblemsOptions): Promise<ModelState> {
  const hasSearchText = repo.notes.some((note) => searchTextsOf(note).length > 0);
  if (!hasSearchText) return Promise.resolve("ready");
  const check = options.checkModel ?? checkModel;
  return check({ environment: options.config.environment });
}

function missingHookProblems(missing: string[]): string[] {
  if (missing.length === 0) return [];
  const names = missing.join(", ");
  return [`The notes for ${names} do not reach the agent, because no zambil hook runs there.`];
}

/**
 * The problems that make notes drop out of a session without a sign: a hook that a note needs and
 * that is not installed, and a missing model. It reads one settings file and two file sizes, so that
 * the hook stays fast. Settings without a zambil hook mean that it runs from other settings, such as
 * those of a project, so they give no warning. `zambil doctor` checks the rest.
 */
export async function findSessionProblems(
  repo: ConfigurationRepo,
  options: SessionProblemsOptions,
): Promise<string[]> {
  const adapter = options.harness ?? harness;
  const path = settingsPath(options.config, adapter);
  const read = options.readSettingsFile ?? readSettings;
  const [settings, model] = await Promise.all([read(path), needsModel(repo, options)]);
  const problems: string[] = [];
  const hooks = settings.ok ? adapter.report(settings.value) : settings;
  if (!hooks.ok) problems.push(`The ${adapter.name} settings ${path} cannot be read.`);
  const isInstalledHere = hooks.ok && Object.keys(hooks.value).length > 0;
  if (hooks.ok && isInstalledHere) {
    const expected = hooksToInstall(repo.notes, adapter);
    const missing = expected.filter(
      (hook) => hook !== options.hook && hooks.value[hook] === undefined,
    );
    problems.push(...missingHookProblems(missing));
  }
  if (model === "missing") problems.push("Similar notes are off, because the model is missing.");
  return problems;
}
