import type { RenderWording } from "@zambil/core/render-wording";
import { quoteArgument } from "@zambil/core/quote-argument";

/** The full path of the repo, so that each printed command reads the repo that the hook read. */
export interface ClaudeCodeWordingOptions {
  root: string;
}

/** The sentence that tells Claude how to find a note by its name, in a repo of any size. */
export function listNotes(options: ClaudeCodeWordingOptions): string {
  const root = quoteArgument(options.root);
  return `To find a note by a part of its name, run \`zambil list <part of the name> --repo ${root}\`.`;
}

/** Tells Claude to open notes with `zambil load` in Bash. */
export function claudeCodeWording(options: ClaudeCodeWordingOptions): RenderWording {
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
