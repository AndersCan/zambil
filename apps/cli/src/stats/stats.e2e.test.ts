import { describe, expect, test } from "vite-plus/test";
import type { CliConfig } from "../config.ts";
import type { Command } from "../command.ts";
import { hookCommand } from "../hook/hook-command.ts";
import { join } from "node:path";
import { loadCommand } from "../load/load-command.ts";
import { mkdtemp } from "node:fs/promises";
import { statsCommand } from "./stats-command.ts";
import { tmpdir } from "node:os";
import { writeTestRepo } from "@zambil/core/write-test-repo";

interface RunOptions {
  args?: string[];
  config: CliConfig;
  stdin?: string;
  now: Date;
}

async function run(command: Command, options: RunOptions) {
  const printed = { stdout: "", stderr: "" };
  const output = {
    write: (text: string) => {
      printed.stdout += text;
    },
    error: (text: string) => {
      printed.stderr += text;
    },
  };
  const stdin = options.stdin ?? "";
  const code = await command.run({
    args: options.args ?? [],
    config: options.config,
    input: { readAll: () => Promise.resolve(stdin) },
    output,
    now: options.now,
  });
  return { code, ...printed };
}

function at(minute: number): Date {
  return new Date(Date.UTC(2026, 11, 11, 10, minute));
}

const ids = { session_id: "s1", cwd: "/home/ada/shop" };

describe("zambil stats", () => {
  test("counts what a hook, a z:<name> and zambil load gave the agent, the most recently used first", async () => {
    const repo = await writeTestRepo({
      "deploy.md": "---\ndescription: How to deploy the shop.\n---\nRun the deploy script.\n",
      "greet.md": "---\ndescription: Greet the user.\nhooks: [session-start]\n---\nSay hello.\n",
      "idle.md": "---\ndescription: A note nobody uses.\n---\nNothing here.\n",
    });
    const cacheHome = await mkdtemp(join(tmpdir(), "zambil-cache-"));
    const environment = { home: "/home/ada", workingFolder: "/", repo, cacheHome };
    const config: CliConfig = { environment };
    const start = { ...ids, hook_event_name: "SessionStart", source: "startup" };
    await run(hookCommand, { config, stdin: JSON.stringify(start), now: at(0) });
    const prompt = { ...ids, hook_event_name: "UserPromptSubmit", prompt: "z:deploy now" };
    await run(hookCommand, { config, stdin: JSON.stringify(prompt), now: at(1) });
    await run(loadCommand, { args: ["deploy"], config, now: at(5) });
    const stats = await run(statsCommand, { config, now: at(10) });
    const rows = stats.stdout
      .trimEnd()
      .split("\n")
      .map((line) => line.split(/ {2,}/).slice(0, 4));
    expect({ code: stats.code, stderr: stats.stderr, rows }).toEqual({
      code: 0,
      stderr: "",
      rows: [
        ["NAME", "USES", "OFFERS", "LAST USED"],
        ["deploy", "2", "0", "5 min ago"],
        ["greet", "1", "0", "10 min ago"],
        ["idle", "0", "0", "never"],
      ],
    });
  });
});
