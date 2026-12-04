import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, test } from "vite-plus/test";
import { spikePluginSource } from "./fixture-plugin.ts";

interface Session {
  sessionID: string;
  parts: unknown[];
  message: { id: string };
}

/** Loads the generated plugin from a temp file, with a logPath inside a temp dir. */
async function loadPlugin(logPath: string) {
  const dir = mkdtempSync(join(tmpdir(), "zambil-spike-plugin-"));
  const file = join(dir, "spike-plugin.mjs");
  writeFileSync(file, spikePluginSource({ logPath }));
  try {
    const mod: { SpikePlugin: (input: { client: unknown }) => Promise<Record<string, unknown>> } =
      await import(pathToFileURL(file).href);
    return mod.SpikePlugin;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Runs the plugin's chat.message hook once against a client whose session.get returns `got`. */
async function runHook(got: () => Promise<unknown>) {
  const logDir = mkdtempSync(join(tmpdir(), "zambil-spike-plugin-log-"));
  const logPath = join(logDir, "spike.jsonl");
  try {
    const SpikePlugin = await loadPlugin(logPath);
    const hooks = await SpikePlugin({ client: { session: { get: got } } });
    const hook = hooks["chat.message"] as (
      input: { sessionID: string },
      output: Session,
    ) => Promise<void>;
    const output: Session = { sessionID: "ses_x", parts: [], message: { id: "msg_1" } };
    await hook({ sessionID: "ses_x" }, output);
    const lines = readFileSync(logPath, "utf8")
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    return { parts: output.parts, lines };
  } finally {
    rmSync(logDir, { recursive: true, force: true });
  }
}

describe("spike plugin", () => {
  test("a top-level session gets SPIKE-PROMPT and status ok", async () => {
    const result = await runHook(() => Promise.resolve({ data: {} }));
    expect(result.parts).toEqual([
      expect.objectContaining({ type: "text", text: "SPIKE-PROMPT", synthetic: true }),
    ]);
    expect(result.lines).toEqual([
      expect.objectContaining({ sessionID: "ses_x", status: "ok", text: "SPIKE-PROMPT" }),
    ]);
  });

  test("a subagent session gets SPIKE-CHILD and its parent id", async () => {
    const result = await runHook(() => Promise.resolve({ data: { parentID: "ses_top" } }));
    expect(result.parts).toEqual([expect.objectContaining({ text: "SPIKE-CHILD" })]);
    expect(result.lines).toEqual([
      expect.objectContaining({ parentID: "ses_top", status: "ok", text: "SPIKE-CHILD" }),
    ]);
  });

  test("an error result is logged as failed, not ok", async () => {
    const result = await runHook(() => Promise.resolve({ error: { name: "NotFound" } }));
    expect(result.lines).toEqual([
      expect.objectContaining({ status: 'failed: {"name":"NotFound"}', text: "SPIKE-PROMPT" }),
    ]);
    expect(result.lines[0]?.parentID).toBeUndefined();
  });

  test("a rejected lookup is logged as failed", async () => {
    const result = await runHook(() => Promise.reject(new Error("boom")));
    expect(result.lines).toEqual([
      expect.objectContaining({ status: "failed: Error: boom", text: "SPIKE-PROMPT" }),
    ]);
  });
});
