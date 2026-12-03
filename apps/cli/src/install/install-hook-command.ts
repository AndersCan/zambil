import { nodeFolders, stableProgramPath } from "./node-folders.ts";
import type { CliConfig } from "../config.ts";
import { hookCommandLine } from "./hook-line/hook-command-line.ts";
import { join } from "node:path";
/** The startup config, and the full path of `zambil` on the `PATH`. */
export interface InstallHookCommandOptions {
  config: CliConfig;
  zambilPath: string;
}

/** The command line that `zambil install` writes into each zambil hook for this repo now. */
export async function installHookCommand(
  repoRoot: string,
  options: InstallHookCommandOptions,
): Promise<string> {
  const { environment, searchPath } = options.config;
  const cacheHome = environment.cacheHome ?? join(environment.home, ".cache");
  const compileCache = join(cacheHome, "zambil", "node-compile-cache");
  const search = { searchPath: searchPath ?? [] };
  const [folders, zambilPath] = await Promise.all([
    nodeFolders(search),
    stableProgramPath(options.zambilPath, search),
  ]);
  return hookCommandLine({
    zambilPath,
    repoRoot,
    compileCache,
    nodeFolders: folders,
  });
}
