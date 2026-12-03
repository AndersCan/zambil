import { mainPath, npmPathAdvice } from "../install/link-hint.ts";
import { readFile, realpath } from "node:fs/promises";
import type { CheckResult } from "./check-result.ts";
import { harness } from "../harness.ts";
import { npmInstallCommand } from "../install/hook-line/npm-install-command.ts";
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

/** Whether `zambil` is on the `PATH`, and whether it runs the zambil that runs now. */
export async function checkZambilLink(zambilPath: string | undefined): Promise<CheckResult> {
  if (zambilPath === undefined) {
    return {
      level: "fail",
      text: `zambil is not on your PATH. ${harness.name} and the agent run zambil by name.`,
      details: [npmPathAdvice],
      fixes: [npmInstallCommand],
    };
  }
  const [target, here] = await Promise.all([runFile(zambilPath), runFile(mainPath())]);
  if (target === here) {
    return { level: "ok", text: `zambil on your PATH is ${zambilPath}, which runs ${target}.` };
  }
  return {
    level: "warn",
    text: `zambil on your PATH is ${zambilPath}, which runs ${target}, not this zambil ${here}.`,
    details: ["The hooks run the zambil on your PATH."],
  };
}
