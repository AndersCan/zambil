import { fileURLToPath } from "node:url";
import { npmInstallCommand } from "@zambil/claude-code/npm-install-command";

/** The command to run again after the fix, for example `zambil install`. */
export interface LinkHintOptions {
  command: string;
}

/**
 * The file that starts the zambil that runs now: `src/main.ts` in a clone, or `dist/main.js` in the
 * npm package, where all of the bundle is in one folder.
 */
export function mainPath(): string {
  const isSourceTree = import.meta.url.endsWith(".ts");
  return fileURLToPath(new URL(isSourceTree ? "../main.ts" : "./main.js", import.meta.url));
}

/** What to do when the folder of the programs that npm installs is not on the `PATH`. */
export const npmPathAdvice =
  "If zambil is installed already, put the folder of the global programs on your PATH. For npm it is the bin folder in the folder that `npm prefix -g` prints. For pnpm, run `pnpm setup`.";

/** What to do when `zambil` is not on the `PATH`: install it, or fix the `PATH`. */
export function linkHint(options: LinkHintOptions): string {
  return [
    `zambil is not on your PATH. The agent runs zambil by name. Install it, then run ${options.command} again:`,
    "",
    `  ${npmInstallCommand}`,
    "",
    npmPathAdvice,
  ].join("\n");
}
