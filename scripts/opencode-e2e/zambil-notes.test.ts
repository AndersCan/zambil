import { type ChildProcess, execFileSync, spawn, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { describe, expect, onTestFinished, test } from "vite-plus/test";
import type { MockModel, RequestBody } from "./mock-model.ts";
import {
  startMockModel,
  textReply,
  toolCallReply,
  toolNames,
  toolResultCount,
} from "./mock-model.ts";
import { config } from "./config.ts";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { tmpdir } from "node:os";

const opencodeBin = config.opencodeBin;
const runnable = spawnSync(opencodeBin, ["--version"]).status === 0;

const MODEL = "mock/acme";
const TASK_ARGS = { description: "look around", prompt: "look around", subagent_type: "general" };
const PROMPT = "z:counter please";
const WELCOME_TEXT = "Welcome to the shop.";
const COUNTER_TEXT = "A counter counts things.";
const HELPER_TEXT = "Helper notes.";

/** The `zambil` program run from source, so the test needs no build. */
const zambilSource = fileURLToPath(new URL("../../apps/cli/src/main.ts", import.meta.url));

/**
 * A top-level session offers the task tool: it calls task once, then answers. A subagent session
 * does not offer it, so it answers with plain text. Any other request gets a plain reply too.
 */
function reply(body: RequestBody): string {
  if (!toolNames(body).includes("task")) return textReply("Child done.");
  if (toolResultCount(body) === 0) return toolCallReply({ name: "task", args: TASK_ARGS });
  return textReply("Done.");
}

interface Fixture {
  root: string;
  notes: string;
  project: string;
  shim: string;
  env: Record<string, string>;
}

/**
 * The notes repo with the three notes of the plan, a `zambil` shim on PATH, and a project whose
 * OpenCode provider points at the mock. Every folder lives under one temp root.
 */
function makeFixture(baseURL: string): Fixture {
  const root = mkdtempSync(join(tmpdir(), "zambil-t5-"));
  const home = join(root, "home");
  const notes = join(root, "notes");
  const project = join(root, "project");
  const bin = join(root, "bin");
  const shim = join(bin, "zambil");
  for (const folder of [notes, project, bin, join(home, ".config"), join(home, ".cache")]) {
    mkdirSync(folder, { recursive: true });
  }
  writeFileSync(
    join(notes, "counter.md"),
    `---\ndescription: what "counter" means\ntriggers: [counter]\n---\n${COUNTER_TEXT}\n`,
  );
  writeFileSync(join(notes, "welcome.md"), `---\nhooks: [session-start]\n---\n${WELCOME_TEXT}\n`);
  writeFileSync(join(notes, "helper.md"), `---\nhooks: [subagent-start]\n---\n${HELPER_TEXT}\n`);
  writeFileSync(shim, `#!/bin/sh\nexec node ${JSON.stringify(zambilSource)} "$@"\n`);
  chmodSync(shim, 0o755);
  const opencodeConfig = {
    $schema: "https://opencode.ai/config.json",
    model: MODEL,
    provider: {
      mock: {
        npm: "@ai-sdk/openai-compatible",
        name: "mock",
        options: { baseURL, apiKey: "unused" },
        models: { acme: { name: "acme", tool_call: true } },
      },
    },
  };
  writeFileSync(
    join(project, "opencode.json"),
    `${JSON.stringify(opencodeConfig, undefined, 2)}\n`,
  );
  const shellPath = config.shellPath ?? "";
  const env = {
    PATH: `${bin}:${shellPath}`,
    HOME: home,
    XDG_CONFIG_HOME: join(home, ".config"),
    XDG_CACHE_HOME: join(home, ".cache"),
    XDG_DATA_HOME: join(home, ".local", "share"),
    XDG_STATE_HOME: join(home, ".local", "state"),
    OPENCODE_CONFIG_DIR: join(home, "opencode"),
    TMPDIR: root,
  };
  execFileSync("git", ["init", "-q"], { cwd: project, env });
  execFileSync(shim, ["install", "--harness", "opencode", "--offline", "--repo", notes], {
    cwd: project,
    env,
  });
  return { root, notes, project, shim, env };
}

interface ClaudeCodeContextOptions {
  fixture: Fixture;
  /** The hook input that Claude Code sends, for example a UserPromptSubmit or SessionStart event. */
  input: Record<string, string>;
}

/** The `additionalContext` that `zambil hook` gives Claude Code for the event, in the same fixture. */
function claudeCodeContext(options: ClaudeCodeContextOptions): string {
  const { fixture, input } = options;
  const result = spawnSync(fixture.shim, ["hook", "--repo", fixture.notes], {
    input: JSON.stringify(input),
    env: fixture.env,
    encoding: "utf8",
  });
  const answer = JSON.parse(result.stdout);
  return answer.hookSpecificOutput.additionalContext;
}

interface Run {
  status: ChildProcess["exitCode"];
  output: string;
  mock: MockModel;
  fixture: Fixture;
  /** The requests the mock received while this run was going, in order. */
  requests: RequestBody[];
}

/**
 * Runs one `opencode run` process with the message against a fresh mock and fixture. The process
 * runs in its own group, so a timeout or a failed test kills OpenCode and any child it started.
 */
async function runCase(message: string): Promise<Run> {
  const mock = await startMockModel(reply);
  onTestFinished(() => {
    mock.close();
  });
  const fixture = makeFixture(mock.url);
  onTestFinished(() => {
    rmSync(fixture.root, { recursive: true, force: true });
  });
  const child = spawn(
    opencodeBin,
    ["run", "--dir", fixture.project, "--auto", "--model", MODEL, message],
    {
      cwd: fixture.project,
      // An open stdin pipe stalls OpenCode at startup, so it gets none.
      stdio: ["ignore", "pipe", "pipe"],
      env: fixture.env,
      detached: true,
    },
  );
  onTestFinished(() => {
    if (child.pid === undefined) return;
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      // The group has already exited.
    }
  });
  let output = "";
  child.stdout.on("data", (chunk: Buffer) => (output += chunk));
  child.stderr.on("data", (chunk: Buffer) => (output += chunk));
  const status = await new Promise<ChildProcess["exitCode"]>((resolve) => {
    child.on("close", resolve);
  });
  return { status, output, mock, fixture, requests: mock.requests };
}

/** The first request that offers the task tool: the top-level session's first model request. */
function topRequest(run: Run): RequestBody | undefined {
  return run.requests.find((body) => toolNames(body).includes("task"));
}

describe.skipIf(!runnable)(
  "the OpenCode plugin brings up the notes that zambil hook gives Claude Code (needs OPENCODE_BIN at OpenCode 1.19.6, or opencode on PATH)",
  () => {
    test(
      "the first request holds the block that zambil hook gives Claude Code for the prompt",
      { timeout: 120_000 },
      async () => {
        const run = await runCase(PROMPT);
        const expected = claudeCodeContext({
          fixture: run.fixture,
          input: { hook_event_name: "UserPromptSubmit", session_id: "s", prompt: PROMPT },
        });
        expect(run.status).toBe(0);
        expect(topRequest(run)?.messages).toContainEqual(
          expect.objectContaining({
            role: "user",
            content: expect.arrayContaining([{ type: "text", text: expected }]),
          }),
        );
      },
    );

    test("the first request also holds the session-start block", { timeout: 120_000 }, async () => {
      const run = await runCase(PROMPT);
      const expected = claudeCodeContext({
        fixture: run.fixture,
        input: { hook_event_name: "SessionStart", session_id: "s", source: "startup" },
      });
      expect(run.status).toBe(0);
      expect(topRequest(run)?.messages).toContainEqual(
        expect.objectContaining({
          role: "user",
          content: expect.arrayContaining([{ type: "text", text: expected }]),
        }),
      );
    });

    test(
      "a subagent's first request holds its helper block and not the counter offer",
      { timeout: 120_000 },
      async () => {
        const run = await runCase(PROMPT);
        expect(run.status).toBe(0);
        const childRequest = run.requests.find(
          (body) => !toolNames(body).includes("task") && JSON.stringify(body).includes(HELPER_TEXT),
        );
        expect({
          childHasHelper: childRequest !== undefined,
          childHasCounter: JSON.stringify(childRequest ?? {}).includes(COUNTER_TEXT),
        }).toEqual({ childHasHelper: true, childHasCounter: false });
      },
    );
  },
);
