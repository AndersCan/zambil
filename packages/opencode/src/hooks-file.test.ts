import { connectHooks, disconnectHooks, reportHooks } from "./hooks-file.ts";
import { describe, expect, test } from "vite-plus/test";

const command = "zambil hook --harness opencode --repo /home/u/proj";

describe("the zambil.json hooks", () => {
  test("connect sets exactly the named hooks, and keeps the other keys", () => {
    const once = connectHooks({ other: true }, { hooks: ["prompt"], command });
    expect(once).toEqual({ other: true, hooks: { prompt: [command] } });
    const twice = connectHooks(once, { hooks: ["prompt", "session-start"], command });
    expect(twice).toEqual({
      other: true,
      hooks: { prompt: [command], "session-start": [command] },
    });
  });

  test("disconnect removes the zambil commands and keeps every other setting", () => {
    const connected = connectHooks(
      { other: true },
      { hooks: ["prompt", "session-start"], command },
    );
    const withUserHook = {
      other: true,
      hooks: { prompt: [command, "echo mine"], "session-start": [command] },
    };
    expect(disconnectHooks(withUserHook)).toEqual({
      ok: true,
      value: { other: true, hooks: { prompt: ["echo mine"] } },
    });
    expect(disconnectHooks(connected)).toEqual({ ok: true, value: { other: true, hooks: {} } });
  });

  test("disconnect removes a zambil command run by absolute path", () => {
    const absolute = "/usr/bin/zambil hook --harness opencode --repo /home/u/proj";
    expect(disconnectHooks({ other: true, hooks: { prompt: [absolute] } })).toEqual({
      ok: true,
      value: { other: true, hooks: {} },
    });
  });

  test("report gives the connected hooks, and a left when they are malformed", () => {
    expect(reportHooks({ hooks: { prompt: [command] } })).toEqual({
      ok: true,
      value: { prompt: [command] },
    });
    expect(reportHooks({})).toEqual({ ok: true, value: {} });
    expect(reportHooks({ hooks: "prompt" })).toEqual({
      ok: false,
      error: "its `hooks` value is not an object",
    });
    expect(reportHooks({ hooks: { prompt: command } })).toEqual({
      ok: false,
      error: "its `hooks.prompt` value is not a list of commands",
    });
    expect(reportHooks({ hooks: { prompt: [1] } })).toEqual({
      ok: false,
      error: "its `hooks.prompt` value is not a list of commands",
    });
    expect(disconnectHooks({ hooks: { prompt: 1 } })).toEqual({
      ok: false,
      error: "its `hooks.prompt` value is not a list of commands",
    });
  });
});
