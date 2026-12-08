import { spawnSync } from "node:child_process";

/** The OpenCode version that the end-to-end tests are written for. */
export const requiredOpenCodeVersion = "1.19.6";

/** How long a binary may take to report its version before it counts as not runnable. */
const versionTimeoutMs = 5_000;

/** True when the binary runs and reports the version that the tests need. */
export function isRequiredOpenCode(bin: string): boolean {
  const result = spawnSync(bin, ["--version"], {
    encoding: "utf8",
    timeout: versionTimeoutMs,
    killSignal: "SIGKILL",
  });
  return result.status === 0 && result.stdout.split(/\s+/).includes(requiredOpenCodeVersion);
}
