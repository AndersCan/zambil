import { describe, expect, test } from "vite-plus/test";
import { keepSessionNotes, readSessionNotes } from "./session-notes.ts";
import { mkdtemp, readdir, utimes } from "node:fs/promises";
import type { HookRequest } from "@zambil/core/harness";
import { join } from "node:path";
import { sessionFileMaxAge } from "./session-file.ts";
import { tmpdir } from "node:os";
const now = new Date(2026, 10, 27, 9, 0);

describe("session notes, start hooks", () => {
  test("a subagent-start without agent_id keeps the main session's notes", async () => {
    const cacheHome = await mkdtemp(join(tmpdir(), "zambil-sessions-"));
    const options = { environment: { home: "/home/ada", workingFolder: "/", cacheHome }, now };
    const prompt: HookRequest = {
      input: { kind: "prompt", hook: "prompt", prompt: "hi" },
      session: { sessionId: "s1" },
    };
    await keepSessionNotes(prompt, { ...options, before: {}, added: { a: "v1" } });
    const unnamed: HookRequest = {
      input: { kind: "plain", hook: "subagent-start" },
      session: { sessionId: "s1" },
    };
    await readSessionNotes(unnamed, options);
    expect(await readSessionNotes(prompt, options)).toEqual({ ok: true, value: { a: "v1" } });
  });

  test("only session-start removes old session files, not subagent-start", async () => {
    const cacheHome = await mkdtemp(join(tmpdir(), "zambil-sessions-"));
    const options = { environment: { home: "/home/ada", workingFolder: "/", cacheHome }, now };
    const old: HookRequest = {
      input: { kind: "prompt", hook: "prompt", prompt: "hi" },
      session: { sessionId: "old" },
    };
    await keepSessionNotes(old, { ...options, before: {}, added: { a: "v1" } });
    const folder = join(cacheHome, "zambil", "sessions");
    const longAgo = new Date(now.getTime() - sessionFileMaxAge - 1000);
    await utimes(join(folder, "old.json"), longAgo, longAgo);
    const subagent: HookRequest = {
      input: { kind: "plain", hook: "subagent-start" },
      session: { sessionId: "s1", agentId: "a1" },
    };
    await readSessionNotes(subagent, options);
    expect(await readdir(folder)).toEqual(["old.json"]);
  });
});
