import { describe, expect, it } from "vite-plus/test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const source = join(import.meta.dirname, "..", "apps", "cli", "src");

/** Words that name one harness, or a file that only one harness has. */
const harnessWord =
  /isOpenCode|isClaudeCode|['"`](?:opencode|claude-code)['"`]|pluginPath|saveSkillPath|opencodePlugin|isZambilPlugin|isWrittenSaveSkill|@zambil\/(?:claude-code|opencode)\//;

function sourceFiles(): string[] {
  const entries = readdirSync(source, { recursive: true, encoding: "utf8" });
  return entries.filter((path) => path.endsWith(".ts") && !path.endsWith(".test.ts"));
}

describe("the CLI source", () => {
  it("names a harness only in harness.ts, so that a new harness is one adapter and one line there", () => {
    const naming = sourceFiles().filter((path) => {
      if (path === "harness.ts") return false;
      return harnessWord.test(readFileSync(join(source, path), "utf8"));
    });
    expect(naming).toEqual([]);
  });
});
