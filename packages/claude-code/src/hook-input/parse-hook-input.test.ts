import { describe, expect, test } from "vite-plus/test";

/** A hook payload as JSON text, in the shape of a recorded Claude Code session. */
function hookPayload(hookEventName: string, fields: Record<string, unknown>): string {
  const commonFields = {
    session_id: "cb2b4f53-402c-410e-beaf-baa0b2af3da0",
    transcript_path: "/home/ada/.claude/projects/-home-ada-shop/cb2b4f53.jsonl",
    cwd: "/home/ada/shop",
    prompt_id: "240455de-a235-4fcf-a7c4-732b73376928",
    permission_mode: "default",
  };
  return JSON.stringify({ ...commonFields, hook_event_name: hookEventName, ...fields });
}
import { parseHookInput } from "./parse-hook-input.ts";
const session = { sessionId: "cb2b4f53-402c-410e-beaf-baa0b2af3da0" };

const folder = "/home/ada/shop";

describe("parseHookInput", () => {
  test("reads the prompt and the plain hooks zambil connects, from real payload shapes", () => {
    const parsed = [
      parseHookInput(hookPayload("SessionStart", { source: "startup" })),
      parseHookInput(hookPayload("UserPromptSubmit", { prompt: "Use z:deploy" })),
      parseHookInput(hookPayload("SubagentStart", { agent_id: "a1", agent_type: "Explore" })),
    ];
    expect(parsed).toEqual([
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
          input: { kind: "prompt", hook: "prompt", prompt: "Use z:deploy" },
          session,
          folder,
        },
      },
      {
        ok: true,
        value: {
          input: { kind: "plain", hook: "subagent-start" },
          session: { ...session, agentId: "a1" },
          folder,
        },
      },
    ]);
  });

  test("gives no request for a hook that zambil does not connect, such as a tool hook or Stop", () => {
    const parsed = [
      parseHookInput(hookPayload("Notification", { message: "Claude needs your permission" })),
      parseHookInput(hookPayload("SessionEnd", { reason: "other" })),
      parseHookInput(hookPayload("PreToolUse", { tool_name: "Bash", tool_input: {} })),
      parseHookInput(hookPayload("Stop", { stop_hook_active: false })),
    ];
    const ignore = { ok: true, value: undefined };
    expect(parsed).toEqual([ignore, ignore, ignore, ignore]);
  });

  test("describes input that is not a hook payload", () => {
    const parsed = [
      parseHookInput(""),
      parseHookInput("[1]"),
      parseHookInput('{"prompt":"hi"}'),
      parseHookInput(hookPayload("UserPromptSubmit", {})),
    ];
    expect(parsed).toEqual([
      { ok: false, error: "the input is not JSON: Unexpected end of JSON input" },
      { ok: false, error: "the input is not a JSON object" },
      { ok: false, error: "the input has no hook_event_name" },
      { ok: false, error: "UserPromptSubmit input has no prompt" },
    ]);
  });
});

describe("parseHookInput folder", () => {
  test("gives no folder for an empty cwd", () => {
    const parsed = parseHookInput(hookPayload("SessionStart", { source: "startup", cwd: "" }));
    expect(parsed).toEqual({
      ok: true,
      value: { input: { kind: "plain", hook: "session-start", source: "startup" }, session },
    });
  });
});
