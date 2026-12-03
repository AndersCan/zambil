import { quoteArgument } from "@zambil/core/quote-argument";
import type { RenderWording } from "@zambil/core/render-wording";
/** The full path of the repo, so that each printed command reads the repo that the hook read. */
export interface AgentWordingOptions {
  root: string;
}

/** The sentence that tells the agent how to find a note by its name, in a repo of any size. */
export function listNotes(options: AgentWordingOptions): string {
  const root = quoteArgument(options.root);
  return `To find a note by a part of its name, run \`zambil list <part of the name> --repo ${root}\`.`;
}

/** Tells the agent to open notes with `zambil load` in its shell tool. */
export function agentWording(options: AgentWordingOptions): RenderWording {
  const repoFlag = `--repo ${quoteArgument(options.root)}`;

  function loadCommand(target: string): string {
    const quoted = quoteArgument(target);
    return `zambil load ${quoted} ${repoFlag}`;
  }

  return {
    openNote: (target) => `To read [[${target}]], run \`${loadCommand(target)}\`.`,
    openExpired: (target) =>
      `To read [[${target}]] anyway, run \`${loadCommand(target)} --expired\`.`,
    loadCommand,
  };
}
