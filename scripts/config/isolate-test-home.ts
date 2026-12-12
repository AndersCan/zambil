import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Makes a fresh temp folder and returns its path. */
export function unsafeMakeTempFolder(): string {
  return mkdtempSync(join(tmpdir(), "zambil-test-home-"));
}

/** Removes a folder and everything in it. */
export function unsafeRemoveFolder(path: string): void {
  rmSync(path, { recursive: true, force: true });
}

interface IsolateTestHomeOptions {
  variables?: NodeJS.ProcessEnv;
  makeTempFolder?: () => string;
  removeFolder?: (path: string) => void;
}

/**
 * Points every config folder a test could reach at a fresh temp folder and unsets `ZAMBIL_REPO`, so a
 * test that reaches a real config folder by mistake writes there instead of `~/.config`, `~/.claude`,
 * `~/.pi` or the user's repo. Returns the function that removes the temp folder.
 */
export function isolateTestHome(options: IsolateTestHomeOptions = {}): () => void {
  const variables = options.variables ?? process.env;
  const removeFolder = options.removeFolder ?? unsafeRemoveFolder;
  const root = (options.makeTempFolder ?? unsafeMakeTempFolder)();
  variables.XDG_CONFIG_HOME = join(root, "config");
  variables.XDG_CACHE_HOME = join(root, "cache");
  variables.CLAUDE_CONFIG_DIR = join(root, "claude");
  variables.OPENCODE_CONFIG_DIR = join(root, "opencode");
  variables.PI_CODING_AGENT_DIR = join(root, "pi");
  delete variables.ZAMBIL_REPO;
  return () => removeFolder(root);
}

/** Vitest global setup: it runs before the workers start, so they inherit the variables. */
export function setup(): () => void {
  return isolateTestHome();
}
