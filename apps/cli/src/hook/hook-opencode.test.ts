import { describe, expect, test } from "vite-plus/test";
import { mkdtemp, rm } from "node:fs/promises";
import { hookCommand } from "./hook-command.ts";
import { join } from "node:path";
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

  test("answers a session-start with the notes that start the session, in the wire version", async () => {
    const repo = await writeTestRepo({
      "a.md": "---\ndescription: Shop start.\nhooks: [session-start]\n---\nA.\n",
    });
    const stdin = JSON.stringify({
      v: 1,
      hook: "session-start",
      sessionId: "ses_A",
      source: "startup",
      cwd: "/home/ada/shop",
    });
    const result = await runOpencodeHook({ repo, stdin });
    const answer = JSON.parse(result.stdout);
    expect({
      code: result.code,
      v: answer.v,
      hasNote: answer.context.includes('<zambil-note name="a" kind="note" reason="session-start"'),
      systemMessage: answer.systemMessage,
    }).toEqual({ code: 0, v: 1, hasNote: true, systemMessage: undefined });
  });

  test("answers a session-start for a missing notes folder with no system message, since the plugin shows none", async () => {
    const parent = await mkdtemp(join(tmpdir(), "zambil-missing-"));
    const missing = join(parent, "notes");
    const stdin = JSON.stringify({
      v: 1,
      hook: "session-start",
      sessionId: "ses_A",
      source: "startup",
      cwd: "/home/ada/shop",
    });
    try {
      const result = await runOpencodeHook({ repo: missing, stdin });
      expect({ code: result.code, stdout: result.stdout }).toEqual({ code: 0, stdout: "" });
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  });

  test("answers a subagent-start for the child session with the notes of subagent-start", async () => {
    const repo = await writeTestRepo({
      "a.md": "---\ndescription: Shop agent.\nhooks: [subagent-start]\n---\nA.\n",
    });
    const stdin = JSON.stringify({
      v: 1,
      hook: "subagent-start",
      sessionId: "ses_A",
      agentId: "ses_B",
      cwd: "/home/ada/shop",
    });
    const result = await runOpencodeHook({ repo, stdin });
    const answer = JSON.parse(result.stdout);
    expect({
      code: result.code,
      v: answer.v,
      hasNote: answer.context.includes('reason="subagent-start"'),
    }).toEqual({ code: 0, v: 1, hasNote: true });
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
