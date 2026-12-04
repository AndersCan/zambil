import { describe, expect, test } from "vite-plus/test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { isRecord } from "./mock-model.ts";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { spikePluginSource } from "./fixture-plugin.ts";
import { tmpdir } from "node:os";

type Parts = Array<Record<string, unknown>>;

interface Hooks {
  event: (input: { event: unknown }) => Promise<void>;
  "chat.message": (
    input: { sessionID: string },
    output: { message: { id: string }; parts: Parts },
  ) => Promise<void>;
}

type PluginFactory = (input: { client: unknown }) => Promise<Hooks>;

interface ClientOptions {
  /** What session.get resolves to. */
  result?: unknown;
  /** Whether session.get rejects. */
  throws?: boolean;
}

interface RunOptions {
  client: ClientOptions;
  sessionID: string;
  /** An event delivered before the message, e.g. session.created. */
  event?: unknown;
}

interface RunResult {
  parts: Parts;
  log: Array<Record<string, unknown>>;
}

/** Loads the generated plugin from a temp file, sends one message, and reads what it logged. */
async function runPlugin(options: RunOptions): Promise<RunResult> {
  const dir = mkdtempSync(join(tmpdir(), "zambil-plugin-test-"));
  const logPath = join(dir, "log.jsonl");
  try {
    const file = join(dir, "plugin.mjs");
    writeFileSync(file, spikePluginSource({ logPath }));
    const mod: { SpikePlugin: PluginFactory } = await import(pathToFileURL(file).href);
    const client = {
      session: {
        get: async () => {
          if (options.client.throws === true) throw new Error("lookup down");
          return options.client.result;
        },
      },
    };
    const hooks = await mod.SpikePlugin({ client });
    if (options.event !== undefined) await hooks.event({ event: options.event });
    const parts: Parts = [];
    await hooks["chat.message"](
      { sessionID: options.sessionID },
      {
        message: { id: "msg_1" },
        parts,
      },
    );
    return { parts, log: readLog(logPath) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function readLog(path: string): Array<Record<string, unknown>> {
  const lines: Array<Record<string, unknown>> = [];
  for (const raw of readFileSync(path, "utf8").split("\n")) {
    if (raw === "") continue;
    const parsed: unknown = JSON.parse(raw);
    if (isRecord(parsed)) lines.push(parsed);
  }
  return lines;
}

describe("spike plugin parent lookup", () => {
  test("session.get gives the parent, and the part is synthetic", async () => {
    const run = await runPlugin({
      client: { result: { data: { parentID: "ses_top" } } },
      sessionID: "ses_child",
    });
    expect(run).toEqual({
      parts: [
        {
          type: "text",
          text: "SPIKE-CHILD",
          synthetic: true,
          id: expect.any(String),
          sessionID: "ses_child",
          messageID: "msg_1",
        },
      ],
      log: [
        {
          sessionID: "ses_child",
          parentID: "ses_top",
          lookup: "session.get",
          status: "ok",
          text: "SPIKE-CHILD",
        },
      ],
    });
  });

  test("a top-level session has no parent and gets SPIKE-PROMPT", async () => {
    const run = await runPlugin({ client: { result: { data: {} } }, sessionID: "ses_top" });
    expect(run.parts.map((part) => part.text)).toEqual(["SPIKE-PROMPT"]);
    expect(run.log).toEqual([
      {
        sessionID: "ses_top",
        lookup: "session.get",
        status: "ok",
        text: "SPIKE-PROMPT",
      },
    ]);
  });

  test("a thrown session.get falls back to the session.created parentID", async () => {
    const run = await runPlugin({
      client: { throws: true },
      sessionID: "ses_child",
      event: {
        type: "session.created",
        properties: { info: { id: "ses_child", parentID: "ses_top" } },
      },
    });
    expect(run.parts.map((part) => part.text)).toEqual(["SPIKE-CHILD"]);
    expect(run.log).toEqual([
      {
        sessionID: "ses_child",
        parentID: "ses_top",
        lookup: "event",
        status: "ok",
        text: "SPIKE-CHILD",
      },
    ]);
  });

  test("a failed lookup with no event is logged as failed", async () => {
    const run = await runPlugin({ client: { throws: true }, sessionID: "ses_unknown" });
    expect(run.log).toEqual([
      {
        sessionID: "ses_unknown",
        lookup: "none",
        status: "failed: Error: lookup down",
        text: "SPIKE-PROMPT",
      },
    ]);
  });
});
