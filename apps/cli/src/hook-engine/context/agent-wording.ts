import { quoteArgument } from "@zambil/core/quote-argument";
import type { RenderWording } from "@zambil/core/render-wording";
/**
 * The full path of the repo, so that each printed command reads the repo that the hook read, and
 * whether a command with no `--repo` reads that repo too. Then the commands leave the path out, so that
 * the agent opens a note with `zambil load` and not as a file.
 */
export interface AgentWordingOptions {
  root: string;
  bareReadsRepo?: boolean;
}

function repoFlag(options: AgentWordingOptions): string {
  return options.bareReadsRepo === true ? "" : ` --repo ${quoteArgument(options.root)}`;
}

/** The sentence that tells the agent how to find a note by its name, in a repo of any size. */
export function listNotes(options: AgentWordingOptions): string {
  return `To find a note by a part of its name, run \`zambil list <part of the name>${repoFlag(options)}\`.`;
}

/** Tells the agent to open notes with `zambil load` in its shell tool. */
export function agentWording(options: AgentWordingOptions): RenderWording {
  const flag = repoFlag(options);

  function loadCommand(target: string): string {
    const quoted = quoteArgument(target);
    return `zambil load ${quoted}${flag}`;
  }

  return {
    openNote: (target) => `To read [[${target}]], run \`${loadCommand(target)}\`.`,
    openExpired: (target) =>
      `To read [[${target}]] anyway, run \`${loadCommand(target)} --expired\`.`,
    loadCommand,
  };
}
