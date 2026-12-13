import { harness, settingsPath } from "../harness.ts";
import type { CliConfig } from "../config.ts";
import type { ConfigurationRepo } from "@zambil/core/configuration-repo";
import type { ConnectedHooks } from "@zambil/core/harness";
import type { Either } from "@zambil/core/either";
import { hooksToInstall } from "../hook-engine/hooks-to-install.ts";
import { isHookName } from "@zambil/core/is-hook-name";
import type { Note } from "@zambil/core/note";
import { parseHookCommand } from "../doctor/parse-hook-command.ts";
import { readSettings } from "../install/settings-file.ts";
import { zambilCommand } from "../doctor/zambil-command.ts";

/** What install would add for the repo, and the zambil hooks in the settings now. Read once, then asked about any note. */
export interface InstallState {
  /** The settings file that install writes. */
  path: string;
  /** The hooks that install adds for the repo's notes. */
  expected: ReturnType<typeof hooksToInstall>;
  /** The zambil hooks in the settings by name. Undefined when there is nothing to say: the settings are unreadable, or hold only the zambil hooks of other repos (install would move them). */
  installed: ConnectedHooks | undefined;
}

/** The startup config, and how to read the settings file (the default reads it from disk). */
export interface ReadInstallOptions {
  config: CliConfig;
  read?: typeof readSettings | undefined;
}

/** Reads the install state of the repo: the settings file, and whether its zambil hooks read this repo. */
export async function readInstallState(
  repo: ConfigurationRepo,
  options: ReadInstallOptions,
): Promise<InstallState> {
  const expected = hooksToInstall(repo.notes, harness);
  const path = settingsPath(options.config);
  const read = options.read ?? readSettings;
  const settings = await read(path);
  const installed = settings.ok ? harness.report(settings.value) : settings;
  if (!installed.ok) return { path, expected, installed: undefined };
  const commands = Object.values(installed.value).flat();
  const readsRepo = commands.some((command) => parseHookCommand(command).repoRoot === repo.root);
  const isOtherReposOnly = commands.length > 0 && !readsRepo;
  return { path, expected, installed: isOtherReposOnly ? undefined : installed.value };
}

/** The install state of a repo that a reload loaded. A repo that did not load keeps the state it had. */
export interface ReloadInstallOptions {
  previous: InstallState;
  config: CliConfig;
  read?: typeof readSettings | undefined;
}

/** The install state after a reload: read again when the repo loaded, the previous state when it did not. */
export function reloadInstallState(
  loaded: Either<string, ConfigurationRepo>,
  options: ReloadInstallOptions,
): Promise<InstallState> {
  if (!loaded.ok) return Promise.resolve(options.previous);
  return readInstallState(loaded.value, { config: options.config, read: options.read });
}

/** The install state that `hintFor` reads, and the `--repo` flag for the command it prints. */
export interface HintForOptions {
  state: InstallState;
  repoFlag: string | undefined;
}

/**
 * What to print when the note names a hook that install adds but that has no zambil hook in the default
 * harness settings yet. A hook that is already there needs no install. Pure: the state comes from `readInstallState`.
 */
export function hintFor(note: Note, options: HintForOptions): string | undefined {
  const { state } = options;
  const { installed } = state;
  if (installed === undefined) return undefined;
  const missing: string[] = [];
  for (const hook of note.hooks) {
    if (!isHookName(hook)) continue;
    if (state.expected.includes(hook) && !Object.hasOwn(installed, hook)) missing.push(hook);
  }
  if (missing.length === 0) return undefined;
  const names = missing.join(", ");
  const install = zambilCommand("install", { repoFlag: options.repoFlag });
  return [
    `The note names ${names}, but the zambil hooks in ${state.path} do not run there yet for this note.`,
    `To connect it, the user runs: ${install}`,
    `Then the note reaches the agent from the next ${harness.name} session on.`,
  ].join("\n");
}

/** The repo after the save, the startup config, and the `--repo` flag for the command. */
export interface InstallHintOptions {
  repo: ConfigurationRepo;
  config: CliConfig;
  repoFlag: string | undefined;
}

/** What `zambil save` prints for a note that names a hook install has not connected yet. */
export async function installHint(
  note: Note,
  options: InstallHintOptions,
): Promise<string | undefined> {
  const state = await readInstallState(options.repo, { config: options.config });
  return hintFor(note, { state, repoFlag: options.repoFlag });
}

/** What `zambil host` needs: a reload that also reads the install state again, and the hint for a saved note. */
export interface HostInstallHint {
  reload: () => Either<string, ConfigurationRepo>;
  hookHint: (note: Note) => string | undefined;
}

/** The options of `hostInstallHint`: how the host reloads the repo, and the `--repo` flag for the command. */
export interface HostInstallHintOptions {
  config: CliConfig;
  load: () => Either<string, ConfigurationRepo>;
  repoFlag: string | undefined;
  read?: typeof readSettings | undefined;
}

/**
 * The install hint for `zambil host`. The state is read at start, and again on each reload that loads the repo;
 * a reload runs at once but its state lands when the read finishes.
 */
export async function hostInstallHint(
  repo: ConfigurationRepo,
  options: HostInstallHintOptions,
): Promise<HostInstallHint> {
  const { config, load, read, repoFlag } = options;
  let state = await readInstallState(repo, { config, read });
  return {
    reload: () => {
      const loaded = load();
      void reloadInstallState(loaded, { previous: state, config, read }).then((next) => {
        state = next;
      });
      return loaded;
    },
    hookHint: (note) => hintFor(note, { state, repoFlag }),
  };
}
