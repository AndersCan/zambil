/**
 * Test setup: each test file runs with a throwaway home. os.homedir(), XDG_* and CLAUDE_CONFIG_DIR
 * point into it, so a unit test that reads the real ~/.config or ~/.claude finds nothing and fails.
 * The downloaded search model stays visible through a symlink, since the e2e search tests need it.
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll } from "vite-plus/test";

function isolateHome(): void {
  const realModels = join(homedir(), ".cache", "zambil", "models");
  const home = mkdtempSync(join(tmpdir(), "zambil-test-home-"));
  process.env.HOME = home;
  process.env.XDG_CONFIG_HOME = join(home, ".config");
  process.env.XDG_CACHE_HOME = join(home, ".cache");
  process.env.CLAUDE_CONFIG_DIR = join(home, ".claude");
  process.env.ZAMBIL_TEST_REAL_MODELS = realModels;
  delete process.env.ZAMBIL_REPO;
  mkdirSync(join(home, ".cache", "zambil"), { recursive: true });
  if (existsSync(realModels)) symlinkSync(realModels, join(home, ".cache", "zambil", "models"));
  afterAll(() => {
    rmSync(home, { recursive: true, force: true });
  });
}

isolateHome();
