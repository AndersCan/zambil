import { describe, expect, test } from "vite-plus/test";
import { readPluginInput, writeWireOutput } from "./plugin-wire.ts";
import type { HookResult } from "./harness.ts";

function readInput(text: string) {
  return readPluginInput(text, { installHint: "zambil install --harness opencode" });
}

const folder = "/home/u/proj";
const session = { sessionId: "ses_A" };

describe("readInput", () => {
  test("reads the three wire examples into the hook requests they stand for", () => {
    const prompt = readInput(
      JSON.stringify({
        v: 1,
        hook: "prompt",
        sessionId: "ses_A",
        prompt: "increase my counter by 5",
        cwd: folder,
      }),
    );
    const sessionStart = readInput(
      JSON.stringify({
        v: 1,
        hook: "session-start",
        sessionId: "ses_A",
        source: "startup",
        cwd: folder,
      }),
    );
    const subagentStart = readInput(
      JSON.stringify({
        v: 1,
        hook: "subagent-start",
        sessionId: "ses_A",
        agentId: "ses_B",
        cwd: folder,
      }),
    );
    expect([prompt, sessionStart, subagentStart]).toEqual([
      {
        ok: true,
        value: {
          input: { kind: "prompt", hook: "prompt", prompt: "increase my counter by 5" },
          session,
          folder,
        },
      },
      {
        ok: true,
        value: {
          input: { kind: "plain", hook: "session-start", source: "startup" },
          session,
          folder,
        },
      },
      {
        ok: true,
        value: {
          input: { kind: "plain", hook: "subagent-start" },
          session: { sessionId: "ses_A", agentId: "ses_B" },
          folder,
        },
      },
    ]);
  });

  test("gives undefined for a hook that zambil does not connect", () => {
    expect(readInput(JSON.stringify({ v: 1, hook: "stop", sessionId: "ses_A" }))).toEqual({
      ok: true,
      value: undefined,
    });
  });

  test("names each way the input can be wrong", () => {
    expect(readInput("{not json")).toEqual({
      ok: false,
      error: expect.stringMatching(/^the input is not JSON: /),
    });
    expect(readInput("[]")).toEqual({ ok: false, error: "the input is not a JSON object" });
    expect(readInput(JSON.stringify({ v: 2, hook: "prompt", prompt: "hi" }))).toEqual({
      ok: false,
      error:
        "the plugin sends wire version 2, and this zambil reads 1. Run zambil install --harness opencode.",
    });
    expect(readInput(JSON.stringify({ hook: "prompt", prompt: "hi" }))).toEqual({
      ok: false,
      error:
        "the plugin sends wire version undefined, and this zambil reads 1. Run zambil install --harness opencode.",
    });
    expect(readInput(JSON.stringify({ v: 1, hook: "prompt", sessionId: "ses_A" }))).toEqual({
      ok: false,
      error: "prompt input has no prompt",
    });
  });

  test("leaves out an empty session id, agent id or folder", () => {
    expect(
      readInput(JSON.stringify({ v: 1, hook: "prompt", sessionId: "", prompt: "hi" })),
    ).toEqual({
      ok: true,
      value: { input: { kind: "prompt", hook: "prompt", prompt: "hi" } },
    });
    expect(
      readInput(
        JSON.stringify({
          v: 1,
          hook: "prompt",
          sessionId: "ses_A",
          agentId: "",
          cwd: "",
          prompt: "hi",
        }),
      ),
    ).toEqual({
      ok: true,
      value: { input: { kind: "prompt", hook: "prompt", prompt: "hi" }, session },
    });
  });
});

describe("readPluginInput install hint", () => {
  test("names the install hint that the caller passes", () => {
    expect(
      readPluginInput(JSON.stringify({ v: 2, hook: "prompt" }), {
        installHint: "zambil install --harness pi",
      }),
    ).toEqual({
      ok: false,
      error:
        "the plugin sends wire version 2, and this zambil reads 1. Run zambil install --harness pi.",
    });
  });
});

describe("writeWireOutput", () => {
  function write(result: HookResult): string {
    return writeWireOutput({ result, input: { kind: "plain", hook: "session-start" } });
  }

  test("writes nothing when there is no context and no system message", () => {
    expect(write({ context: "" })).toBe("");
    expect(write({ context: "", systemMessage: "" })).toBe("");
  });

  test("omits a missing system message from the output", () => {
    expect(write({ context: "note" })).toBe(JSON.stringify({ v: 1, context: "note" }));
  });

  test("writes context alone without a system message key", () => {
    expect(write({ context: "note", systemMessage: "" })).toBe(
      JSON.stringify({ v: 1, context: "note" }),
    );
  });

  test("writes a system message with an empty context", () => {
    expect(write({ context: "", systemMessage: "heads up" })).toBe(
      JSON.stringify({ v: 1, context: "", systemMessage: "heads up" }),
    );
  });

  test("writes both context and system message", () => {
    expect(write({ context: "note", systemMessage: "heads up" })).toBe(
      JSON.stringify({ v: 1, context: "note", systemMessage: "heads up" }),
    );
  });
});
