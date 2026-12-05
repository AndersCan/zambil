import { describe, expect, test } from "vite-plus/test";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const packageRoot = fileURLToPath(new URL("..", import.meta.url));
const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

describe("the @zambil/opencode package", () => {
  test("every export points at a file that exists", () => {
    const manifest = JSON.parse(readFileSync(`${packageRoot}package.json`, "utf8"));
    const targets: string[] = Object.values(manifest.exports);
    expect(targets.length).toBeGreaterThan(0);
    const missing = targets.filter((target) => !existsSync(`${packageRoot}${target}`));
    expect(missing).toEqual([]);
  });

  test("the lockfile has an entry for the package", () => {
    const lock = readFileSync(`${repoRoot}pnpm-lock.yaml`, "utf8");
    const entries = lock.split("\n").filter((line) => line === "  packages/opencode:");
    expect(entries).toEqual(["  packages/opencode:"]);
  });
});
