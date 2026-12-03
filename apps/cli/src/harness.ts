// The only file in apps/cli that names a harness. Every other file takes the harness from here.
import { claudeCodeHarness } from "@zambil/claude-code/harness";
import type { CliConfig } from "./config.ts";
import type { Harness } from "@zambil/core/harness";
import { join } from "node:path";
import { saveSkillName } from "@zambil/claude-code/save-skill";
/** The harness that zambil connects to. */
export const harness: Harness = claudeCodeHarness;

/** The harness folder: `CLAUDE_CONFIG_DIR`, or `~/.claude`, the same as Claude Code reads. */
function harnessFolder(config: CliConfig): string {
  return config.claudeConfigFolder ?? join(config.environment.home, ".claude");
}

/** The user settings of the harness, where its hooks go. */
export function settingsPath(config: CliConfig): string {
  return join(harnessFolder(config), "settings.json");
}

/** The `SKILL.md` of the skill that earlier versions of zambil wrote. */
export function saveSkillPath(config: CliConfig): string {
  return join(harnessFolder(config), "skills", saveSkillName, "SKILL.md");
}

export { isWrittenSaveSkill, saveSkillName, saveSkillText } from "@zambil/claude-code/save-skill";
