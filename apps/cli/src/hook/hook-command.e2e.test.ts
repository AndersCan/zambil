import { describe, expect, test } from "vite-plus/test";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { hookCommand } from "./hook-command.ts";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { writeTestRepo } from "@zambil/core/write-test-repo";

interface HookRunOptions {
  stdin: string;
  repo: string;
  cacheHome: string;
}

async function runHook(args: string[], options: HookRunOptions) {
  const printed = { stdout: "", stderr: "" };
  const output = {
    write: (text: string) => {
      printed.stdout += text;
    },
    error: (text: string) => {
      printed.stderr += text;
    },
  };
  const environment = {
    home: "/home/ada",
    workingFolder: "/",
    configHome: "/nowhere",
    cacheHome: options.cacheHome,
    repo: options.repo,
  };
  const code = await hookCommand.run({
    args,
    config: { environment },
    input: { readAll: () => Promise.resolve(options.stdin) },
    output,
    now: new Date(2026, 10, 27),
  });
  return { code, ...printed };
}

const ids = { session_id: "s1", cwd: "/home/ada/shop" };

function prompt(text: string): string {
  return JSON.stringify({ ...ids, hook_event_name: "UserPromptSubmit", prompt: text });
}

function noteNames(stdout: string): string[] {
  const matches = stdout.matchAll(/<zambil-note name=\\"(?<name>\w+)\\"/g);
  return [...matches].map((match) => match.groups?.name ?? "");
}

const userPrompt = prompt("Hi");

const sessionStart = JSON.stringify({ ...ids, hook_event_name: "SessionStart", source: "startup" });

describe("zambil hook, usage log", () => {
  const at = new Date(2026, 10, 27).toISOString();

  test("logs a note that the session start hook adds with reason hook and the hook name", async () => {
    const repo = await writeTestRepo({ "a.md": "---\nhooks: session-start\n---\nA.\n" });
    const cacheHome = await mkdtemp(join(tmpdir(), "zambil-cache-"));
    await runHook([], { stdin: sessionStart, repo, cacheHome });
    const usage = await readFile(join(cacheHome, "zambil", "usage.jsonl"), "utf8");
    expect(usage).toBe(
      `${JSON.stringify({ at, repo, note: "a", reason: "hook", hook: "session-start" })}\n`,
    );
  });

  test("logs a note that the prompt names with z:<name> with reason named and the prompt hook", async () => {
    const repo = await writeTestRepo({ "b.md": "B.\n" });
    const cacheHome = await mkdtemp(join(tmpdir(), "zambil-cache-"));
    await runHook([], { stdin: prompt("Use z:b"), repo, cacheHome });
    const usage = await readFile(join(cacheHome, "zambil", "usage.jsonl"), "utf8");
    expect(usage).toBe(
      `${JSON.stringify({ at, repo, note: "b", reason: "named", hook: "prompt" })}\n`,
    );
  });

  test("writes no log file when the hook adds no note", async () => {
    const repo = await writeTestRepo({ "a.md": "A.\n" });
    const cacheHome = await mkdtemp(join(tmpdir(), "zambil-cache-"));
    const result = await runHook([], { stdin: userPrompt, repo, cacheHome });
    expect({
      names: noteNames(result.stdout),
      logged: existsSync(join(cacheHome, "zambil", "usage.jsonl")),
    }).toEqual({ names: [], logged: false });
  });

  test("prints on standard error when the cache folder cannot be created, and still exits with 0", async () => {
    const repo = await writeTestRepo({ "a.md": "---\nhooks: session-start\n---\nA.\n" });
    const blockerFolder = await mkdtemp(join(tmpdir(), "zambil-blocker-"));
    const blocker = join(blockerFolder, "file");
    await writeFile(blocker, "");
    const cacheHome = join(blocker, "cache");
    const result = await runHook([], { stdin: sessionStart, repo, cacheHome });
    expect({
      code: result.code,
      names: noteNames(result.stdout),
      stderr: result.stderr.match(/^zambil hook: cannot log the notes it added: .+$/m) !== null,
    }).toEqual({ code: 0, names: ["a"], stderr: true });
  });
});
