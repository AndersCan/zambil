import { isAbsolute } from "node:path";
import { locateRepo } from "@zambil/core/locate-repo";
import type { UserEnvironment } from "@zambil/core/locate-repo";

/**
 * Whether a command with no `--repo` finds the repo at `root`, from `ZAMBIL_REPO` or the user config
 * file. A relative `ZAMBIL_REPO` does not count, because the agent can run the command in another folder.
 */
export function bareReadsRepo(root: string, environment: UserEnvironment): boolean {
  const located = locateRepo({ environment });
  if (!located.ok || located.value.root !== root) return false;
  const { source, written } = located.value;
  return (
    source !== "environment" || isAbsolute(written) || written === "~" || written.startsWith("~/")
  );
}
