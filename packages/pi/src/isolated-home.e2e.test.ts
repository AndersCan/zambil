import { readFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vite-plus/test";

it("runs the package tests with a throwaway home", () => {
  expect(homedir().startsWith(tmpdir())).toBe(true);
  expect(() => readFileSync(join(homedir(), ".claude", "settings.json"), "utf8")).toThrow(/ENOENT/);
});
