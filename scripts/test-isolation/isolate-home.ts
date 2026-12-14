/**
 * Test setup: each test file runs with a throwaway home. os.homedir(), XDG_* and CLAUDE_CONFIG_DIR
 * point into it, so a unit test that reads the real ~/.config or ~/.claude finds nothing and fails.
 * The downloaded search model stays visible through a symlink, since the e2e search tests need it.
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll } from "vite-plus/test";
import { testEnv } from "../config/test-env.ts";

interface LinkModelOptions {
  realHome: string;
  home: string;
  makeFolder?: (path: string) => void;
  linkFolder?: (options: UnsafeLinkModelOptions) => void;
}

interface UnsafeLinkModelOptions {
  realModels: string;
  link: string;
}

interface IsolateHomeOptions {
  /** The real home, where the downloaded model is looked up. Defaults to `os.homedir()`. */
  realHome?: string;
  /** Registers the cleanup that removes the temp home. Defaults to vitest's `afterAll`. */
  register?: (cleanup: () => void) => void;
  /** The variables to set. Defaults to the test environment. */
  env?: NodeJS.ProcessEnv;
  makeHome?: () => string;
  linkModel?: (options: LinkModelOptions) => void;
  removeHome?: (home: string) => void;
}

function unsafeMakeHome(): string {
  return mkdtempSync(join(tmpdir(), "zambil-test-home-"));
}

function unsafeMakeFolder(path: string): void {
  mkdirSync(path, { recursive: true });
}

function unsafeLinkModel(options: UnsafeLinkModelOptions): void {
  if (existsSync(options.realModels)) symlinkSync(options.realModels, options.link);
}

function unsafeRemoveHome(home: string): void {
  rmSync(home, { recursive: true, force: true });
}

function linkModel(options: LinkModelOptions): void {
  (options.makeFolder ?? unsafeMakeFolder)(join(options.home, ".cache", "zambil"));
  (options.linkFolder ?? unsafeLinkModel)({
    realModels: join(options.realHome, ".cache", "zambil", "models"),
    link: join(options.home, ".cache", "zambil", "models"),
  });
}

/** Points HOME and the config folders at a fresh temp home, and returns that home. */
export function isolateHome(options: IsolateHomeOptions = {}): string {
  const realHome = options.realHome ?? homedir();
  const register = options.register ?? ((cleanup: () => void) => afterAll(cleanup));
  const env = options.env ?? testEnv;
  const home = (options.makeHome ?? unsafeMakeHome)();
  env.HOME = home;
  env.XDG_CONFIG_HOME = join(home, ".config");
  env.XDG_CACHE_HOME = join(home, ".cache");
  env.CLAUDE_CONFIG_DIR = join(home, ".claude");
  delete env.ZAMBIL_REPO;
  (options.linkModel ?? linkModel)({ realHome, home });
  register(() => (options.removeHome ?? unsafeRemoveHome)(home));
  return home;
}
