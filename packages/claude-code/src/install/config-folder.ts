import type { HarnessEnvironment } from "@zambil/core/harness";
import { join } from "node:path";

/** The Claude Code folder: `CLAUDE_CONFIG_DIR`, or `~/.claude`, the same as Claude Code reads. */
export function configFolder(environment: HarnessEnvironment): string {
  return environment.variables.CLAUDE_CONFIG_DIR ?? join(environment.home, ".claude");
}
