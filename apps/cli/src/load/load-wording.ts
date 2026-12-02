import { quoteArgument } from "@zambil/core/quote-argument";
import type { RenderWording } from "@zambil/core/render-wording";

/** The full path of the repo when the user named it with `--repo`, so that each printed command reads the same repo. */
export interface LoadWordingOptions {
  repo: string | undefined;
}

/** Tells the agent to open notes with `zambil load`. */
export function loadWording(options: LoadWordingOptions): RenderWording {
  const repoFlag = options.repo === undefined ? "" : ` --repo ${quoteArgument(options.repo)}`;

  function loadCommand(target: string): string {
    const quoted = quoteArgument(target);
    return `zambil load ${quoted}${repoFlag}`;
  }

  return {
    openNote: (target) => `To read [[${target}]], run \`${loadCommand(target)}\`.`,
    openExpired: (target) =>
      `To read [[${target}]] anyway, run \`${loadCommand(target)} --expired\`.`,
    loadCommand,
  };
}
