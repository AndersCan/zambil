import { describe, expect, test } from "vite-plus/test";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const installScript = resolve(import.meta.dirname, "..", "install.sh");

describe("install.sh", () => {
  test("changes nothing, and tells the user to point the hooks of their harness at zambil install", () => {
    const result = spawnSync("sh", [installScript], { encoding: "utf8" });
    expect({
      code: result.status,
      stdout: result.stdout,
      hasHarnessLine: result.stderr.includes(
        "  3. Point the hooks of your harness at the new command:",
      ),
      mentionsClaudeCode: result.stderr.includes("Claude Code"),
    }).toEqual({
      code: 1,
      stdout: "",
      hasHarnessLine: true,
      mentionsClaudeCode: false,
    });
  });
});
