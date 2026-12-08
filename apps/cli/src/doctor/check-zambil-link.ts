import { dirname, join } from "node:path";
import { mainPath, npmPathAdvice } from "../install/link-hint.ts";
import { readFile, realpath } from "node:fs/promises";
import type { CheckResult } from "./check-result.ts";
import { harness } from "../harness.ts";
import { npmInstallCommand } from "../install/hook-line/npm-install-command.ts";
import { quoteArgument } from "@zambil/core/quote-argument";
import { wrap } from "@zambil/core/either";
/** The line that ends a launcher script of pnpm, with the file that it runs. */
const shimTarget = /^# cmd-shim-target=(?<target>.+)$/m;

/** The file that a program runs: where its links end, also through a launcher script of pnpm. */
async function runFile(program: string): Promise<string> {
  const linked = await wrap(realpath(program));
  const path = linked.ok ? linked.value : program;
  const text = await wrap(readFile(path, "utf8"));
  const target = text.ok ? shimTarget.exec(text.value)?.groups?.target : undefined;
  if (target === undefined) return path;
  const resolved = await wrap(realpath(target));
  return resolved.ok ? resolved.value : target;
}

/** The folders of the `PATH`, in order, and the home folder that holds `.local/bin`. */
export interface CheckZambilLinkOptions {
  searchPath: string[];
  home: string;
  /** The zambil that runs now. Defaults to this program's own main file. */
  thisZambil?: string;
}

/** Whether `zambil` is on the `PATH`, and whether it runs the zambil that runs now. */
export async function checkZambilLink(
  zambilPath: string | undefined,
  options: CheckZambilLinkOptions,
): Promise<CheckResult> {
  const { searchPath } = options;
  if (zambilPath === undefined) {
    return {
      level: "fail",
      text: `zambil is not on your PATH. ${harness.name} and the agent run zambil by name.`,
      details: [npmPathAdvice],
      fixes: [npmInstallCommand],
    };
  }
  const [target, here] = await Promise.all([
    runFile(zambilPath),
    runFile(options.thisZambil ?? mainPath()),
  ]);
  if (target === here) {
    return { level: "ok", text: `zambil on your PATH is ${zambilPath}, which runs ${target}.` };
  }
  const text = `zambil on your PATH is ${zambilPath}, which runs ${target}, not this zambil ${here}.`;
  const details = ["The hooks run the zambil on your PATH."];
  const link = `mkdir -p ~/.local/bin && ln -sf ${quoteArgument(here)} ~/.local/bin/zambil`;
  const linkDir = join(options.home, ".local", "bin");
  const linkIndex = searchPath.indexOf(linkDir);
  const otherIndex = searchPath.indexOf(dirname(zambilPath));
  if (linkIndex < 0) {
    return {
      level: "warn",
      text,
      details,
      fixes: [link, 'export PATH="$HOME/.local/bin:$PATH"'],
    };
  }
  if (otherIndex < 0 || linkIndex <= otherIndex) {
    return { level: "warn", text, details, fixes: [link] };
  }
  return {
    level: "warn",
    text,
    details: [...details, `Remove ${zambilPath}, which comes first on your PATH.`],
  };
}
