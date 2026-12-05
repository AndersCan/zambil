// The only file in apps/cli that names a harness. Every other file takes the harness from here.
import { left, right } from "@zambil/core/either";
import { claudeCodeHarness } from "@zambil/claude-code/harness";
import type { CliConfig } from "./config.ts";
import type { Either } from "@zambil/core/either";
import type { Harness } from "@zambil/core/harness";
import { join } from "node:path";
import { opencodeHarness } from "@zambil/opencode/harness";
import { saveSkillName } from "@zambil/claude-code/save-skill";
export { isZambilPlugin, opencodePlugin } from "@zambil/opencode/plugin";

/** The harnesses that zambil connects. */
export type HarnessId = "claude-code" | "opencode";

export const harnessIds: readonly HarnessId[] = ["claude-code", "opencode"];

/** The harness that the commands use without `--harness`. */
export const defaultHarnessId: HarnessId = "claude-code";

export function isClaudeCode(id: HarnessId): boolean {
  return id === "claude-code";
}

export function isOpenCode(id: HarnessId): boolean {
  return id === "opencode";
}

/** The harness that zambil connects to by default, and the one that the commands without `--harness` use. */
export const harness: Harness = claudeCodeHarness;

/** The adapter of a harness. */
export function harnessOf(id: HarnessId): Harness {
  return id === "opencode" ? opencodeHarness : claudeCodeHarness;
}

/** Reads `--harness`. Without it, the harness is Claude Code. */
export function parseHarnessId(value: string | undefined): Either<string, HarnessId> {
  if (value === undefined) return right(defaultHarnessId);
  const found = harnessIds.find((id) => id === value);
  if (found === undefined) {
    const names = harnessIds.join(" or ");
    return left(`--harness takes ${names}, not "${value}".`);
  }
  return right(found);
}

/** The harness folder: `CLAUDE_CONFIG_DIR`, or `~/.claude`, the same as Claude Code reads. */
function harnessFolder(config: CliConfig): string {
  return config.claudeConfigFolder ?? join(config.environment.home, ".claude");
}

/** The OpenCode folder: `OPENCODE_CONFIG_DIR`, else `$XDG_CONFIG_HOME/opencode`, else `~/.config/opencode`. */
function opencodeFolder(config: CliConfig): string {
  return (
    config.opencodeConfigFolder ??
    join(config.environment.configHome ?? join(config.environment.home, ".config"), "opencode")
  );
}

/** The settings of the harness, where its hooks go: Claude Code's `settings.json`, or zambil's `zambil.json` for OpenCode. */
export function settingsPath(config: CliConfig, id: HarnessId = "claude-code"): string {
  if (id === "opencode") return join(opencodeFolder(config), "zambil.json");
  return join(harnessFolder(config), "settings.json");
}

/** The OpenCode plugin that zambil writes, which runs the hooks in `zambil.json`. */
export function pluginPath(config: CliConfig): string {
  return join(opencodeFolder(config), "plugins", "zambil.ts");
}

/** The `SKILL.md` of the skill that earlier versions of zambil wrote. */
export function saveSkillPath(config: CliConfig): string {
  return join(harnessFolder(config), "skills", saveSkillName, "SKILL.md");
}

export { isWrittenSaveSkill, saveSkillName, saveSkillText } from "@zambil/claude-code/save-skill";
