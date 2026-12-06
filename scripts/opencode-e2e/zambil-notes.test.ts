import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";
import { type ChildProcess, execFileSync, spawn, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { MockModel, RequestBody } from "./mock-model.ts";
import {
  startMockModel,
  textReply,
  toolCallReply,
  toolNames,
  toolResultCount,
} from "./mock-model.ts";
import { config } from "./config.ts";
import { createServer as createNetServer } from "node:net";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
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
  env: Record<string, string>;
  notes: string;
  project: string;
  shim: string;
  home: string;
}

/**
 * The notes repo with the three notes of the plan, a `zambil` shim on PATH, and a project whose
 * OpenCode provider points at the mock. Every folder lives under one temp root.
 */
function makeFixture(baseURL: string): Fixture {
  const root = mkdtempSync(join(tmpdir(), "zambil-opencode-notes-"));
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
  return { env, notes, project, shim, home: root };
}

interface ClaudeCodeContextOptions {
  fixture: Fixture;
  prompt: string;
}

/** The `additionalContext` that `zambil hook` gives Claude Code for the prompt, in the same fixture. */
function claudeCodeContext(options: ClaudeCodeContextOptions): string {
  const { fixture, prompt } = options;
  const input = { hook_event_name: "UserPromptSubmit", session_id: "s", prompt };
  const result = spawnSync(fixture.shim, ["hook", "--repo", fixture.notes], {
    input: JSON.stringify(input),
    env: fixture.env,
    encoding: "utf8",
  });
  const answer = JSON.parse(result.stdout);
  return answer.hookSpecificOutput.additionalContext;
}

interface RunResult {
  status: ChildProcess["exitCode"];
  output: string;
}

interface RunOpencodeOptions {
  fixture: Fixture;
  /** Flags that go before the message, for example `--session`. */
  flags: string[];
  message: string;
}

/** Runs `opencode run` once in the project, with the given extra flags before the message. */
function runOpencode(options: RunOpencodeOptions): Promise<RunResult> {
  const { fixture, flags, message } = options;
  const child = spawn(
    opencodeBin,
    ["run", "--dir", fixture.project, "--auto", "--model", MODEL, ...flags, message],
    {
      cwd: fixture.project,
      // An open stdin pipe stalls OpenCode at startup, so it gets none.
      stdio: ["ignore", "pipe", "pipe"],
      env: fixture.env,
    },
  );
  let output = "";
  child.stdout.on("data", (chunk: Buffer) => (output += chunk));
  child.stderr.on("data", (chunk: Buffer) => (output += chunk));
  return new Promise((resolve) => {
    child.on("close", (status) => {
      resolve({ status, output });
    });
  });
}

interface Runs {
  fixture: Fixture;
  mock: MockModel;
  first: RunResult;
  second: RunResult;
  secondFrom: number;
  expected: string;
}

let runs: Runs | undefined;
let cleanup: (() => void) | undefined;

/** A port that nothing listens on now. */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createNetServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      probe.close(() => {
        resolve(port);
      });
    });
  });
}

/**
 * One OpenCode server that holds the plugin for the whole test, so both prompts share one plugin
 * process. `opencode run --attach` sends each message to it.
 */
async function startServer(fixture: Fixture): Promise<{ url: string; stop: () => void }> {
  const port = await freePort();
  const url = `http://127.0.0.1:${String(port)}`;
  const server = spawn(opencodeBin, ["serve", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: fixture.project,
    stdio: ["ignore", "ignore", "ignore"],
    env: fixture.env,
  });
  for (let attempt = 0; attempt < 300; attempt++) {
    const ready = await fetch(`${url}/session`).then(
      (response) => response.ok,
      () => false,
    );
    if (ready) return { url, stop: () => server.kill("SIGKILL") };
    await sleep(200);
  }
  server.kill("SIGKILL");
  throw new Error(`opencode serve did not answer at ${url}`);
}

/** One prompt, then a second prompt in the same session, against the mock. */
async function runTwoPrompts(): Promise<Runs> {
  const mock = await startMockModel(reply);
  const fixture = makeFixture(mock.url);
  const server = await startServer(fixture);
  cleanup = () => {
    server.stop();
    mock.close();
    rmSync(fixture.home, { recursive: true, force: true });
  };
  const expected = claudeCodeContext({ fixture, prompt: PROMPT });
  const first = await runOpencode({
    fixture,
    flags: ["--attach", server.url],
    message: PROMPT,
  });
  const secondFrom = mock.requests.length;
  const second = await runOpencode({
    fixture,
    flags: ["--attach", server.url, "--continue"],
    message: "and one more",
  });
  return { fixture, mock, first, second, secondFrom, expected };
}

describe.skipIf(!runnable)(
  "the OpenCode plugin brings up the notes that zambil hook gives Claude Code (needs OPENCODE_BIN at OpenCode 1.19.6, or opencode on PATH)",
  () => {
    beforeAll(async () => {
      runs = await runTwoPrompts();
    }, 300_000);

    afterAll(() => {
      cleanup?.();
    });

    test("the first request holds the block that zambil hook gives Claude Code for the prompt", () => {
      const { mock, first, expected } = requireRuns();
      expect(first.status).toBe(0);
      const topRequest = mock.requests.find((body) => toolNames(body).includes("task"));
      expect(topRequest?.messages).toContainEqual(
        expect.objectContaining({
          role: "user",
          content: expect.arrayContaining([{ type: "text", text: expected }]),
        }),
      );
    });

    test("the first request also holds the session-start block, and the second prompt does not repeat it", () => {
      const { mock, second, secondFrom } = requireRuns();
      expect(second.status).toBe(0);
      const topRequest = mock.requests.find((body) => toolNames(body).includes("task"));
      let laterTop: RequestBody | undefined;
      for (const body of mock.requests.slice(secondFrom)) {
        if (laterTop === undefined && toolNames(body).includes("task")) laterTop = body;
      }
      expect({
        firstHasWelcome: JSON.stringify(topRequest).includes(WELCOME_TEXT),
        secondWelcomeCount: JSON.stringify(laterTop).split(WELCOME_TEXT).length - 1,
      }).toEqual({ firstHasWelcome: true, secondWelcomeCount: 1 });
    });

    test("a subagent's first request holds its helper block and not the counter offer", () => {
      const { mock } = requireRuns();
      const childRequest = mock.requests.find(
        (body) => !toolNames(body).includes("task") && JSON.stringify(body).includes(HELPER_TEXT),
      );
      expect({
        childHasHelper: childRequest !== undefined,
        childHasCounter: JSON.stringify(childRequest ?? {}).includes(COUNTER_TEXT),
      }).toEqual({ childHasHelper: true, childHasCounter: false });
    });
  },
);

function requireRuns(): Runs {
  if (runs === undefined) throw new Error("the OpenCode runs did not start");
  return runs;
}
