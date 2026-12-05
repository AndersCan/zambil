import { describe, expect, test } from "vite-plus/test";
import { hookCommand } from "./hook-command.ts";
import { join } from "node:path";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { writeTestRepo } from "@zambil/core/write-test-repo";

interface RunOptions {
  repo: string;
  stdin: string;
}

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

async function runOpencodeHook(options: RunOptions): Promise<RunResult> {
  const cacheHome = await mkdtemp(join(tmpdir(), "zambil-cache-"));
  const environment = { home: "/home/ada", workingFolder: "/", configHome: "/nowhere", cacheHome };
  const stdout: string[] = [];
  const stderr: string[] = [];
  const code = await hookCommand.run({
    args: ["--repo", options.repo, "--harness", "opencode"],
    config: { environment },
    input: { readAll: () => Promise.resolve(options.stdin) },
    output: { write: (text) => stdout.push(text), error: (text) => stderr.push(text) },
    now: new Date(2026, 10, 27),
  });
  return { code, stdout: stdout.join(""), stderr: stderr.join("") };
}

function wire(prompt: string): string {
  return JSON.stringify({
    v: 1,
    hook: "prompt",
    sessionId: "ses_A",
    prompt,
    cwd: "/home/ada/shop",
  });
}

describe("zambil hook --harness opencode", () => {
  test("answers a prompt with the wire version and the note block, and prints nothing when no note matches", async () => {
    const repo = await writeTestRepo({
      "a.md": "---\ndescription: Shop orders.\nhooks: [prompt]\n---\nA.\n",
    });
    const answered = await runOpencodeHook({ repo, stdin: wire("Hi") });
    const silent = await runOpencodeHook({
      repo: await writeTestRepo({ "b.md": "B.\n" }),
      stdin: wire("Hi"),
    });
    expect({
      code: answered.code,
      v: JSON.parse(answered.stdout).v,
      hasNote: JSON.parse(answered.stdout).context.includes('<zambil-note name="a"'),
      silentCode: silent.code,
      silent: silent.stdout,
    }).toEqual({ code: 0, v: 1, hasNote: true, silentCode: 0, silent: "" });
  });

  test("reports a wire version that this zambil does not read, and exits with 0", async () => {
    const repo = await writeTestRepo({ "a.md": "---\nhooks: [prompt]\n---\nA.\n" });
    const stdin = JSON.stringify({ v: 2, hook: "prompt", sessionId: "ses_A", prompt: "Hi" });
    const result = await runOpencodeHook({ repo, stdin });
    expect({
      code: result.code,
      stdout: result.stdout,
      stderr: result.stderr.split("\n")[0],
    }).toEqual({
      code: 0,
      stdout: "",
      stderr:
        "zambil hook: the plugin sends wire version 2, and this zambil reads 1. Run zambil install --harness opencode.",
    });
  });
});
