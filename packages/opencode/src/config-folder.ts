import type { HarnessEnvironment } from "@zambil/core/harness";
import { join } from "node:path";

/** The OpenCode folder: `OPENCODE_CONFIG_DIR`, else `$XDG_CONFIG_HOME/opencode`, else `~/.config/opencode`. */
export function configFolder(environment: HarnessEnvironment): string {
  const configHome = environment.configHome ?? join(environment.home, ".config");
  return environment.variables.OPENCODE_CONFIG_DIR ?? join(configHome, "opencode");
}
