import { harnessFlag } from "../harness.ts";
import { nodeFolders, stableProgramPath } from "./node-folders.ts";
import type { CliConfig } from "../config.ts";
import type { Harness } from "@zambil/core/harness";
import { hookCommandLine } from "./hook-line/hook-command-line.ts";
import { join } from "node:path";
/** The startup config, the full path of `zambil` on the `PATH`, and the harness that runs the hook. */
export interface InstallHookCommandOptions {
  config: CliConfig;
  zambilPath: string;
  harness: Harness;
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
  const line = hookCommandLine({
    zambilPath,
    repoRoot,
    compileCache,
    nodeFolders: folders,
  });
  // The command without `--harness` stays as it was, so an install from before --harness is still up to date.
  return `${line}${harnessFlag(options.harness)}`;
}
