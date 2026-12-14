import { delimiter } from "node:path";
import { homedir } from "node:os";
import type { UserEnvironment } from "@zambil/core/locate-repo";

/**
 * Everything the CLI reads from the process at startup. Commands read this, never `process.env`.
 * `variables` holds the environment variables that are set and not empty, from which a harness finds
 * its folder, and `searchPath` holds the folders of `PATH`.
 */
export interface CliConfig {
  environment: UserEnvironment;
  variables?: Readonly<Record<string, string>>;
  searchPath?: string[];
}

function nonEmpty(value: string | undefined): string | undefined {
  return value === undefined || value.trim() === "" ? undefined : value;
}

/**
 * Reads `ZAMBIL_REPO`, `XDG_CONFIG_HOME`, `XDG_CACHE_HOME`, `PATH`, the other environment variables, the
 * home folder and the working folder once. `variables` is the environment, `process.env` unless a test
 * passes its own.
 */
export function readCliConfig(variables: NodeJS.ProcessEnv = process.env): CliConfig {
  const environment: UserEnvironment = { home: homedir(), workingFolder: process.cwd() };
  const repo = nonEmpty(variables.ZAMBIL_REPO);
  if (repo !== undefined) environment.repo = repo;
  const configHome = nonEmpty(variables.XDG_CONFIG_HOME);
  if (configHome !== undefined) environment.configHome = configHome;
  const cacheHome = nonEmpty(variables.XDG_CACHE_HOME);
  if (cacheHome !== undefined) environment.cacheHome = cacheHome;
  const config: CliConfig = {
    environment,
    searchPath: (variables.PATH ?? "").split(delimiter),
  };
  const setVariables: Record<string, string> = {};
  for (const [name, value] of Object.entries(variables)) {
    const set = nonEmpty(value);
    if (set !== undefined) setVariables[name] = set;
  }
  config.variables = setVariables;
  return config;
}

interface RealHomeOptions {
  variables?: NodeJS.ProcessEnv;
  home?: () => string;
}

function unsafeHomedir(): string {
  return homedir();
}

/**
 * The home folder before the test setup moved `HOME` to a throwaway one. A test that links the downloaded
 * model reads it from here.
 */
export function realHome(options: RealHomeOptions = {}): string {
  const variables = options.variables ?? process.env;
  return nonEmpty(variables.ZAMBIL_REAL_HOME) ?? (options.home ?? unsafeHomedir)();
}
