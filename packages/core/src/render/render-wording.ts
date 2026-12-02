/**
 * The words that depend on the agent tool, about a link target such as `deploy#Steps`. `openNote` and
 * `openExpired` return one whole sentence, and `loadCommand` the command that prints the content. An
 * adapter passes its own, so that the core names no tool.
 */
export interface RenderWording {
  openNote: (target: string) => string;
  openExpired: (target: string) => string;
  loadCommand: (target: string) => string;
}
