import { describe, expect, test } from "vite-plus/test";
import type { CliConfig } from "../config.ts";
import { hookCommand } from "./hook-command.ts";
import { join } from "node:path";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";

describe("zambil hook, setup warning", () => {
  test("a subagent-start with a moved notes folder prints no warning", async () => {
    let stdout = "";
    const output = { write: (text: string) => void (stdout += text), error: () => {} };
    const cacheHome = await mkdtemp(join(tmpdir(), "zambil-cache-"));
    const environment = {
      home: "/home/ada",
      workingFolder: "/",
      configHome: "/nowhere",
      cacheHome,
    };
    const config: CliConfig = { environment: { ...environment, repo: "/no/such/repo" } };
    const stdin = JSON.stringify({
      hook_event_name: "SubagentStart",
      session_id: "s1",
      agent_id: "a1",
    });
    const input = { readAll: () => Promise.resolve(stdin) };
    const code = await hookCommand.run({
      args: [],
      config,
      input,
      output,
      now: new Date(2026, 10, 27),
    });
    expect({ code, stdout }).toEqual({ code: 0, stdout: "" });
  });
});
