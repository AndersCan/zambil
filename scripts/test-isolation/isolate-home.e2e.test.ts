import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vite-plus/test";
import { isolateHome } from "./isolate-home.ts";

const cleanups: Array<() => void> = [];
const fixtures: string[] = [];

/** A stand-in for the real home; `withModel` decides whether it has the downloaded model. */
function fixtureHome(withModel: boolean): string {
  const dir = mkdtempSync(join(tmpdir(), "zambil-real-home-"));
  fixtures.push(dir);
  if (withModel) mkdirSync(join(dir, ".cache", "zambil", "models"), { recursive: true });
  return dir;
}

/** Isolates into a plain env object, so the test never touches the real process environment. */
function isolateFor(realHome: string, env: NodeJS.ProcessEnv = {}): string {
  return isolateHome({ realHome, env, register: (cleanup) => cleanups.push(cleanup) });
}

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  for (const dir of fixtures.splice(0)) rmSync(dir, { recursive: true, force: true });
});

it("runs with a throwaway home", () => {
  expect(homedir().startsWith(tmpdir())).toBe(true);
});

it("points every config folder into the throwaway home", () => {
  const env: NodeJS.ProcessEnv = { ZAMBIL_REPO: "/real/repo" };
  const real = fixtureHome(false);
  const home = isolateFor(real, env);
  expect(env.HOME).toBe(home);
  for (const name of ["XDG_CONFIG_HOME", "XDG_CACHE_HOME", "CLAUDE_CONFIG_DIR"]) {
    expect(env[name]?.startsWith(home)).toBe(true);
  }
  expect(env.ZAMBIL_REPO).toBeUndefined();
});

it("cannot read the real claude settings", () => {
  expect(() => readFileSync(join(homedir(), ".claude", "settings.json"), "utf8")).toThrow(/ENOENT/);
});

it("removes the temp home when its cleanup runs", () => {
  const home = isolateFor(fixtureHome(false));
  expect(cleanups).toHaveLength(1);
  expect(existsSync(home)).toBe(true);
  cleanups[0]?.();
  expect(existsSync(home)).toBe(false);
});

it("links the downloaded model in when the real home has one", () => {
  const home = isolateFor(fixtureHome(true));
  expect(existsSync(join(home, ".cache", "zambil", "models"))).toBe(true);
});

it("leaves the model out when the real home has none", () => {
  const home = isolateFor(fixtureHome(false));
  expect(existsSync(join(home, ".cache", "zambil", "models"))).toBe(false);
});
