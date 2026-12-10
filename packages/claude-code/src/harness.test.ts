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
    const [skill] = claudeCodeHarness.oldFiles(environment);
    expect(skill?.path).toBe("/home/u/.claude/skills/zambil-save/SKILL.md");
    expect(skill?.isZambils(saveSkillText({ repoRoot: "/notes" }))).toBe(true);
    expect(skill?.isZambils("my own skill")).toBe(false);
  });
});
