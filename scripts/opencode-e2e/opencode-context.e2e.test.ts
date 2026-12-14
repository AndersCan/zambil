import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { describe, expect, onTestFinished, test } from "vite-plus/test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { MockModel, RequestBody } from "./mock-model.ts";
import {
  startMockModel,
  textReply,
  toolCallReply,
  toolNames,
  toolResultCount,
} from "./mock-model.ts";
import { config } from "./config.ts";
import { isRequiredOpenCode } from "./opencode-version.ts";
import { join } from "node:path";
import { spikePluginSource } from "./fixture-plugin.ts";
import { tmpdir } from "node:os";

const opencodeBin = config.opencodeBin;
const runnable = isRequiredOpenCode(opencodeBin);

const MODEL = "mock/acme";
const TASK_ARGS = { description: "look around", prompt: "look around", subagent_type: "general" };

/**
 * A top-level session offers the task tool: it calls task once, then answers. A subagent session
 * does not offer it, so it answers with plain text. Any other request gets a plain reply too.
 */
function reply(body: RequestBody): string {
  if (!toolNames(body).includes("task")) return textReply("Child done.");
  if (toolResultCount(body) === 0) return toolCallReply({ name: "task", args: TASK_ARGS });
  return textReply("Done.");
}

interface LogLine {
  sessionID: string;
  parentID?: string;
  text: string;
}

function readLog(path: string): LogLine[] {
  const text = readFileSync(path, "utf8");
  const lines: LogLine[] = [];
  for (const line of text.trimEnd().split("\n")) {
    const entry: LogLine = JSON.parse(line);
    lines.push(entry);
  }
  return lines;
}

interface Fixture {
  dir: string;
  home: string;
  logPath: string;
}

/** A git repo whose provider points at the mock, with the spike plugin in a temp home. */
function makeFixture(baseURL: string): Fixture {
  const dir = mkdtempSync(join(tmpdir(), "zambil-opencode-spike-"));
  const home = join(dir, "home");
  const logPath = join(home, "spike.jsonl");
  mkdirSync(join(home, ".config", "opencode", "plugins"), { recursive: true });
  writeFileSync(
    join(home, ".config", "opencode", "plugins", "spike.js"),
    spikePluginSource({ logPath }),
  );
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
  writeFileSync(join(dir, "opencode.json"), `${JSON.stringify(opencodeConfig, undefined, 2)}\n`);
  execFileSync("git", ["init", "-q"], { cwd: dir });
  return { dir, home, logPath };
}

interface RunResult {
  status: ChildProcess["exitCode"];
  output: string;
}

interface RunOptions {
  fixture: Fixture;
  prompt: string;
}

/** Starts `opencode run` in the fixture repo with every XDG folder inside the temp home. */
function startOpencode(options: RunOptions): { child: ChildProcess; done: Promise<RunResult> } {
  const { dir, home } = options.fixture;
  const child = spawn(
    opencodeBin,
    ["run", "--dir", dir, "--auto", "--model", MODEL, options.prompt],
    {
      cwd: dir,
      // An open stdin pipe stalls OpenCode at startup, so it gets none.
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        PATH: config.shellPath,
        HOME: home,
        XDG_CONFIG_HOME: join(home, ".config"),
        XDG_CACHE_HOME: join(home, ".cache"),
        XDG_DATA_HOME: join(home, ".local", "share"),
        XDG_STATE_HOME: join(home, ".local", "state"),
        TMPDIR: dir,
      },
    },
  );
  let output = "";
  child.stdout.on("data", (chunk: Buffer) => (output += chunk));
  child.stderr.on("data", (chunk: Buffer) => (output += chunk));
  const done = new Promise<RunResult>((resolve) => {
    child.on("close", (status) => {
      resolve({ status, output });
    });
  });
  return { child, done };
}

interface SpikeResult {
  run: RunResult;
  mock: MockModel;
  logPath: string;
}

interface SpikeRunOptions {
  prompt: string;
  check: (result: SpikeResult) => void;
}

/** Starts the mock and the fixture, runs OpenCode once, and cleans up when the test ends, even at its timeout. */
async function withSpikeRun(options: SpikeRunOptions): Promise<void> {
  const mock = await startMockModel(reply);
  onTestFinished(() => {
    mock.close();
  });
  const fixture = makeFixture(mock.url);
  const { child, done } = startOpencode({ fixture, prompt: options.prompt });
  onTestFinished(() => {
    child.kill("SIGKILL");
    rmSync(fixture.dir, { recursive: true, force: true });
  });
  const run = await done;
  options.check({ run, mock, logPath: fixture.logPath });
}

describe.skipIf(!runnable)(
  "OpenCode plugin text reaches the model (needs OPENCODE_BIN at OpenCode 1.19.6, or opencode on PATH)",
  () => {
    test(
      "a synthetic text part is in the first request, next to the user's text",
      { timeout: 300_000 },
      async () => {
        await withSpikeRun({
          prompt: "hello",
          check: ({ run, mock }) => {
            expect({ ...run }).toMatchObject({ status: 0 });
            const topRequest = mock.requests.find((body) => toolNames(body).includes("task"));
            expect(topRequest?.messages).toContainEqual(
              expect.objectContaining({
                role: "user",
                content: expect.arrayContaining([{ type: "text", text: "hello" }]),
              }),
            );
            expect(topRequest?.messages).toContainEqual(
              expect.objectContaining({
                role: "user",
                content: expect.arrayContaining([{ type: "text", text: "SPIKE-PROMPT" }]),
              }),
            );
          },
        });
      },
    );

    test(
      "a subagent's session has its parent, and its own text reaches its request",
      { timeout: 300_000 },
      async () => {
        await withSpikeRun({
          prompt: "delegate",
          check: ({ run, mock, logPath }) => {
            expect({ ...run }).toMatchObject({ status: 0 });
            const lines = readLog(logPath);
            const tops = lines.filter((line) => line.parentID === undefined);
            const children = lines.filter((line) => line.parentID !== undefined);
            const top = tops[0];
            const child = children[0];
            expect({
              topLines: tops.length,
              childLines: children.length,
              top: top?.text,
              child: child?.text,
              childParentIsTop: child?.parentID !== undefined && child.parentID === top?.sessionID,
              childRequestHasText: mock.requests.some(
                (body) =>
                  !toolNames(body).includes("task") && JSON.stringify(body).includes("SPIKE-CHILD"),
              ),
            }).toEqual({
              topLines: 1,
              childLines: 1,
              top: "SPIKE-PROMPT",
              child: "SPIKE-CHILD",
              childParentIsTop: true,
              childRequestHasText: true,
            });
          },
        });
      },
    );
  },
);
