import type { HarnessEnvironment } from "@zambil/core/harness";
import { join } from "node:path";

/** The Pi agent folder: `PI_CODING_AGENT_DIR`, else `~/.pi/agent`. */
export function configFolder(environment: HarnessEnvironment): string {
  return environment.variables.PI_CODING_AGENT_DIR ?? join(environment.home, ".pi", "agent");
}
