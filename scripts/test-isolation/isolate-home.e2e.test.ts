import { existsSync, readFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vite-plus/test";

it("runs with a throwaway home", () => {
  expect(homedir().startsWith(tmpdir())).toBe(true);
});

it("cannot read the real claude settings", () => {
  expect(() => readFileSync(join(homedir(), ".claude", "settings.json"), "utf8")).toThrow(/ENOENT/);
});

it("links the downloaded model in exactly when the real one exists", () => {
  const realModels = process.env.ZAMBIL_TEST_REAL_MODELS ?? "";
  expect(existsSync(join(homedir(), ".cache", "zambil", "models"))).toBe(existsSync(realModels));
});
