import { connectHooks, disconnectHooks, reportHooks } from "./zambil-json.ts";
import { describe, expect, test } from "vite-plus/test";

const command = "zambil hook --harness opencode --repo /home/u/proj";

describe("the zambil.json hooks", () => {
  test("connect sets the named hooks, and keeps the other keys", () => {
    const once = connectHooks({ other: true }, { hooks: ["prompt"], command });
    expect(once).toEqual({ other: true, hooks: { prompt: [command] } });
    const twice = connectHooks(once, { hooks: ["prompt", "session-start"], command });
    expect(twice).toEqual({
      other: true,
      hooks: { prompt: [command], "session-start": [command] },
    });
  });

  test("connect keeps the user's own commands at every hook, and replaces older zambil commands", () => {
    const settings = {
      theme: "x",
      hooks: {
        "session-start": ["echo mine"],
        stop: ["echo bye"],
        prompt: ["/usr/bin/zambil hook --old"],
      },
    };
    expect(connectHooks(settings, { hooks: ["prompt"], command })).toEqual({
      theme: "x",
      hooks: { "session-start": ["echo mine"], stop: ["echo bye"], prompt: [command] },
    });
  });

  test("connect puts the zambil command where the older one was, and keeps the user's commands in order", () => {
    const settings = {
      hooks: { prompt: ["zambil hook --old", "echo mine"] },
    };
    expect(connectHooks(settings, { hooks: ["prompt"], command })).toEqual({
      hooks: { prompt: [command, "echo mine"] },
    });
  });

  test("connect drops a hook that held only an older zambil command and is no longer named", () => {
    const settings = {
      hooks: { "session-start": ["zambil hook --old"], prompt: ["zambil hook --old"] },
    };
    expect(connectHooks(settings, { hooks: ["prompt"], command })).toEqual({
      hooks: { prompt: [command] },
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

  test("disconnect returns the settings unchanged when no zambil command is there", () => {
    const settings = { theme: "dark" };
    expect(disconnectHooks(settings)).toEqual({ ok: true, value: { theme: "dark" } });
    const withoutZambil = { theme: "dark", hooks: { stop: ["echo mine"], prompt: [] } };
    expect(disconnectHooks(withoutZambil)).toEqual({ ok: true, value: withoutZambil });
  });

  test("disconnect removes a zambil command run by absolute path", () => {
    const absolute = "/usr/bin/zambil hook --harness opencode --repo /home/u/proj";
    expect(disconnectHooks({ other: true, hooks: { prompt: [absolute] } })).toEqual({
      ok: true,
      value: { other: true, hooks: {} },
    });
  });

  test("connect and disconnect keep a user's own command that only mentions zambil hook", () => {
    const mine = "echo run zambil hook later";
    const settings = { hooks: { stop: [mine, "echo mine"], prompt: ["zambil hook --old"] } };
    expect(connectHooks(settings, { hooks: ["prompt"], command })).toEqual({
      hooks: { stop: [mine, "echo mine"], prompt: [command] },
    });
    expect(disconnectHooks({ hooks: { stop: [mine] } })).toEqual({
      ok: true,
      value: { hooks: { stop: [mine] } },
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
