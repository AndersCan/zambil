import { harness, settingsPath } from "../harness.ts";
import type { CliConfig } from "../config.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import { hooksToInstall } from "../hook-engine/hooks-to-install.ts";
import { isHookName } from "@zambil/core/is-hook-name";
import type { Note } from "@zambil/core/note";
import { parseHookCommand } from "../doctor/parse-hook-command.ts";
import { readSettings } from "../install/settings-file.ts";
import { zambilCommand } from "../doctor/zambil-command.ts";
/** The repo after the save, the startup config, and the `--repo` flag for the command. */
export interface InstallHintOptions {
  repo: ConfigurationRepo;
  config: CliConfig;
  repoFlag: string | undefined;
}

/**
 * What to print when the note names a hook that install adds but that has no zambil hook in the default
 * harness settings yet. A hook that is already there needs no install. When the zambil hooks in the user
 * settings read only other repos, install would move them, so it says nothing.
 */
export async function installHint(
  note: Note,
  options: InstallHintOptions,
): Promise<string | undefined> {
  const { repo, config } = options;
  const expected = hooksToInstall(repo.notes, harness);
  const path = settingsPath(config);
  const settings = await readSettings(path);
  const installed = settings.ok ? harness.report(settings.value) : settings;
  if (!installed.ok) return undefined;
  const commands = Object.values(installed.value).flat();
  const readsRepo = commands.some((command) => parseHookCommand(command).repoRoot === repo.root);
  if (commands.length > 0 && !readsRepo) return undefined;
  const missing: string[] = [];
  for (const hook of note.hooks) {
    if (!isHookName(hook)) continue;
    if (expected.includes(hook) && !Object.hasOwn(installed.value, hook)) missing.push(hook);
  }
  if (missing.length === 0) return undefined;
  const names = missing.join(", ");
  const install = zambilCommand("install", { repoFlag: options.repoFlag });
  return [
    `The note names ${names}, but the zambil hooks in ${path} do not run there yet for this note.`,
    `To connect it, the user runs: ${install}`,
    `Then the note reaches the agent from the next ${harness.name} session on.`,
  ].join("\n");
}
