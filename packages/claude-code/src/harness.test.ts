import { describe, expect, test } from "vite-plus/test";
import { claudeCodeHarness } from "./harness.ts";
import { saveSkillText } from "./install/save-skill.ts";

describe("the Claude Code files", () => {
  const environment = { home: "/home/u", variables: {} };

  test("live in ~/.claude, or in CLAUDE_CONFIG_DIR", () => {
    expect(claudeCodeHarness.settingsPath(environment)).toBe("/home/u/.claude/settings.json");
    const variables = { CLAUDE_CONFIG_DIR: "/cc" };
    expect(claudeCodeHarness.settingsPath({ ...environment, variables })).toBe("/cc/settings.json");
  });

  test("are only the settings, and the save skill of an earlier version is removed", () => {
    expect(claudeCodeHarness.files(environment)).toEqual([]);
    const oldFiles = claudeCodeHarness.oldFiles(environment);
    expect(oldFiles).toEqual([
      {
        name: "the zambil-save skill",
        path: "/home/u/.claude/skills/zambil-save/SKILL.md",
        isZambils: expect.any(Function),
      },
    ]);
    const [skill] = oldFiles;
    const written = saveSkillText({ repoRoot: "/notes" });
    expect([skill?.isZambils(written), skill?.isZambils("my own skill")]).toEqual([true, false]);
  });
});
