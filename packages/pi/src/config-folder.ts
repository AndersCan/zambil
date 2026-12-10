import type { HarnessEnvironment } from "@zambil/core/harness";
import { join } from "node:path";

/**
 * The Pi agent folder, resolved as Pi does (getAgentDir and expandTildePath in Pi's dist/config.js):
 * an empty `PI_CODING_AGENT_DIR` is unset and gives `~/.pi/agent`; `~` is the home folder; a leading
 * `~/` is the home folder joined with the rest; anything else is used as given.
 */
export function configFolder(environment: HarnessEnvironment): string {
  const configuredDir = environment.variables.PI_CODING_AGENT_DIR;
  if (!configuredDir) return join(environment.home, ".pi", "agent");
  if (configuredDir === "~") return environment.home;
  if (configuredDir.startsWith("~/")) return join(environment.home, configuredDir.slice(2));
  return configuredDir;
}
