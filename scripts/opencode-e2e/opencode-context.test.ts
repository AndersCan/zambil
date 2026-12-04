import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vite-plus/test";
import { spikePluginSource } from "./fixture-plugin.ts";
import {
  isRecord,
  offers,
  startMockModel,
  textReply,
  toolCallReply,
  toolResultCount,
} from "./mock-model.ts";
import type { MockModel, RequestBody } from "./mock-model.ts";

/** The OpenCode binary the spike runs: OPENCODE_BIN, else `opencode` on PATH. */
const opencodeBin: string = process.env.OPENCODE_BIN ?? "opencode";
const shellPath: string = process.env.PATH ?? "";

const versionCheck = spawnSync(opencodeBin, ["--version"], { encoding: "utf8" });
const skipReason =
  versionCheck.status === 0 ? undefined : `no runnable ${opencodeBin}; set OPENCODE_BIN`;

const MODEL = "mock/acme";
const TASK_ARGS = { description: "look around", prompt: "look around", subagent_type: "general" };

/**
 * The mock model's replies. A top-level session offers the task tool: it calls task once, then
 * answers. A subagent session does not offer it, so it answers with plain text. Any other request
 * (OpenCode's title generator) gets a plain reply too.
 */
function reply(body: RequestBody): string {
  if (!offers(body, "task")) return textReply("Child done.");
  if (toolResultCount(body) === 0) return toolCallReply({ name: "task", args: TASK_ARGS });
  return textReply("Done.");
}

interface LogLine {
  sessionID: string;
  parentID?: string;
  status: string;
  text: string;
}

function isLogLine(value: unknown): value is LogLine {
  return (
    isRecord(value) &&
    typeof value.sessionID === "string" &&
    (value.parentID === undefined || typeof value.parentID === "string") &&
    typeof value.status === "string" &&
    typeof value.text === "string"
  );
}

function readLog(path: string): LogLine[] {
  const lines: LogLine[] = [];
  if (!existsSync(path)) return lines;
  for (const raw of readFileSync(path, "utf8").split("\n")) {
    if (raw === "") continue;
    const parsed: unknown = JSON.parse(raw);
    if (isLogLine(parsed)) lines.push(parsed);
  }
  return lines;
}

interface FixtureOptions {
  baseURL: string;
  logPath: string;
}

interface Fixture {
  dir: string;
  home: string;
}

/** A git repo whose provider points at the mock, with the spike plugin in the temp home. */
function makeFixture(options: FixtureOptions): Fixture {
  const dir = mkdtempSync(join(tmpdir(), "zambil-opencode-spike-"));
  const home = join(dir, "home");
  mkdirSync(join(home, ".config", "opencode", "plugins"), { recursive: true });
  writeFileSync(
    join(home, ".config", "opencode", "plugins", "spike.js"),
    spikePluginSource({ logPath: options.logPath }),
  );
  const config = {
    $schema: "https://opencode.ai/config.json",
    model: MODEL,
    provider: {
      mock: {
        npm: "@ai-sdk/openai-compatible",
        name: "mock",
        options: { baseURL: options.baseURL, apiKey: "unused" },
        models: { acme: { name: "acme", tool_call: true } },
      },
    },
  };
  writeFileSync(join(dir, "opencode.json"), `${JSON.stringify(config, undefined, 2)}\n`);
  execFileSync("git", ["init", "-q"], { cwd: dir });
  return { dir, home };
}

interface RunOptions {
  fixture: Fixture;
  prompt: string;
}

interface RunResult {
  status: number | undefined;
  output: string;
}

/** Runs `opencode run` in the fixture repo with every XDG folder inside the temp home. */
function runOpencode(options: RunOptions): Promise<RunResult> {
  const { dir, home } = options.fixture;
  return new Promise((resolve) => {
    const child = spawn(
      opencodeBin,
      ["run", "--dir", dir, "--auto", "--model", MODEL, options.prompt],
      {
        cwd: dir,
        // An open stdin pipe stalls OpenCode at startup, so it gets none.
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          PATH: shellPath,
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
    const timer = setTimeout(() => child.kill("SIGKILL"), 240_000);
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ status: undefined, output: output + String(error) });
    });
    child.on("close", (status) => {
      clearTimeout(timer);
      resolve({ status: status ?? undefined, output });
    });
  });
}

/** The body as JSON text, so a string is found wherever OpenCode puts it. */
function bodyText(body: RequestBody | undefined): string {
  return JSON.stringify(body ?? {});
}

interface SpikeSession {
  run: RunResult;
  mock: MockModel;
  lines: LogLine[];
}

interface SpikeRunOptions {
  prompt: string;
  check: (session: SpikeSession) => void;
}

/** Starts the mock and the fixture, runs OpenCode once, and always cleans up what it made. */
async function withSpikeRun(options: SpikeRunOptions): Promise<void> {
  const logDir = mkdtempSync(join(tmpdir(), "zambil-spike-log-"));
  const logPath = join(logDir, "spike.jsonl");
  let mock: MockModel | undefined;
  let fixture: Fixture | undefined;
  try {
    mock = await startMockModel(reply);
    fixture = makeFixture({ baseURL: mock.url, logPath });
    const run = await runOpencode({ fixture, prompt: options.prompt });
    options.check({ run, mock, lines: readLog(logPath) });
  } finally {
    mock?.close();
    if (fixture !== undefined) rmSync(fixture.dir, { recursive: true, force: true });
    rmSync(logDir, { recursive: true, force: true });
  }
}

describe.skipIf(skipReason !== undefined)("OpenCode plugin text reaches the model", () => {
  test(
    "a synthetic text part is in the first request, next to the user's text",
    { timeout: 300_000 },
    async () => {
      await withSpikeRun({
        prompt: "hello",
        check: ({ run, mock, lines }) => {
          expect(run.status).toBe(0);

          const topRequest = mock.requests.find((body) => offers(body, "task"));
          const topText = bodyText(topRequest);
          expect(topText.includes("SPIKE-PROMPT")).toBe(true);
          expect(topText.includes("hello")).toBe(true);

          expect(lines.length > 0).toBe(true);
          expect(lines.filter((line) => line.status !== "ok")).toEqual([]);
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
        check: ({ run, mock, lines }) => {
          expect(run.status).toBe(0);

          const top = lines.find((line) => line.parentID === undefined);
          const child = lines.find((line) => line.parentID !== undefined);
          expect({
            top: top?.text,
            child: child?.text,
            childStatus: child?.status,
            childParentIsTop: child?.parentID !== undefined && child.parentID === top?.sessionID,
            childRequestHasText: mock.requests.some(
              (body) => !offers(body, "task") && bodyText(body).includes("SPIKE-CHILD"),
            ),
          }).toEqual({
            top: "SPIKE-PROMPT",
            child: "SPIKE-CHILD",
            childStatus: "ok",
            childParentIsTop: true,
            childRequestHasText: true,
          });
        },
      });
    },
  );
});
