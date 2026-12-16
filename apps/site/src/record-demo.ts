/**
 * Records the landing page demo with the zambil in this checkout: copies demo-notes/ to a
 * temporary folder, indexes it, starts a session, sends one prompt and loads the offered note.
 * Writes src/demo.json. Run it again after a change to what zambil prints:
 *   node apps/site/src/record-demo.ts
 */
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Either, left, right } from "@zambil/core/either";
import { type Demo, tidyOutput } from "./demo.ts";
import { parseHookAnswer } from "./parse-hook-answer.ts";

const PROMPT = "deploy the shop tonight, and write the script the way z:shell-style says";
const OFFERED = "deploy-shop";

/** Text for the command's standard input, and the environment it runs in. */
interface RunOptions {
  input: string;
  env: NodeJS.ProcessEnv;
}

function zambil(args: string[], options: RunOptions): string {
  const cli = join(import.meta.dirname, "../../cli/src/main.ts");
  return execFileSync(process.execPath, [cli, ...args], {
    encoding: "utf8",
    input: options.input,
    env: options.env,
  });
}

function sessionStartContext(repo: string, env: NodeJS.ProcessEnv): Either<string, string> {
  const hookInput = JSON.stringify({
    hook_event_name: "SessionStart",
    source: "startup",
    session_id: `landing-demo-${randomUUID()}`,
    cwd: repo,
    transcript_path: join(repo, "transcript.jsonl"),
  });
  return parseHookAnswer(zambil(["hook"], { input: hookInput, env }));
}

function readNotes(repo: string): Demo["notes"] {
  const files = readdirSync(repo).filter((file) => file.endsWith(".md"));
  const sorted = files.toSorted();
  return sorted.map((file) => ({
    name: file.slice(0, -3),
    text: readFileSync(join(repo, file), "utf8").trim(),
  }));
}

interface RecordOptions {
  home: string;
}

function record(repo: string, options: RecordOptions): Either<string, Demo> {
  // The temporary repo is the default repo, so printed commands leave out --repo.
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ZAMBIL_REPO: repo,
    HOME: options.home,
    XDG_CONFIG_HOME: join(options.home, "config"),
  };
  zambil(["index"], { input: "", env });
  const promptContext = tidyOutput(
    zambil(["preview", "--cwd", repo, "--", PROMPT], { input: "", env }),
    { repo },
  );
  if (!promptContext.includes(`name="${OFFERED}"`) || !promptContext.includes('reason="z"')) {
    return left(`the prompt no longer brings shell-style and offers ${OFFERED}:\n${promptContext}`);
  }
  const sessionStart = sessionStartContext(repo, env);
  if (!sessionStart.ok) return sessionStart;
  const loaded = zambil(["load", OFFERED], { input: "", env });
  return right({
    notes: readNotes(repo),
    sessionStart: tidyOutput(sessionStart.value, { repo }),
    prompt: PROMPT,
    promptContext,
    load: {
      command: `zambil load ${OFFERED}`,
      output: tidyOutput(loaded, { repo }),
    },
  });
}

function main(): void {
  const site = join(import.meta.dirname, "..");
  // The real path, so that output naming /private/var on macOS is tidied like /var.
  const repo = realpathSync(mkdtempSync(join(tmpdir(), "zambil-landing-")));
  cpSync(join(site, "demo-notes"), repo, { recursive: true });
  const home = mkdtempSync(join(tmpdir(), "zambil-landing-home-"));
  let demo: Either<string, Demo> = left("the recording stopped");
  try {
    demo = record(repo, { home });
  } finally {
    rmSync(repo, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
  if (!demo.ok) {
    process.exitCode = 1;
    console.error(`record-demo: ${demo.error}`);
    return;
  }
  writeFileSync(join(site, "src/demo.json"), `${JSON.stringify(demo.value, undefined, 2)}\n`);
}

main();
