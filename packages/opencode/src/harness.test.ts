import { describe, expect, test } from "vite-plus/test";
import { opencodeHarness } from "./harness.ts";

const input = { kind: "prompt", hook: "prompt", prompt: "hi" } as const;

describe("the OpenCode output", () => {
  test("is empty when there is nothing to say", () => {
    expect(opencodeHarness.writeOutput({ result: { context: "" }, input })).toBe("");
    expect(opencodeHarness.writeOutput({ result: { context: "", systemMessage: "" }, input })).toBe(
      "",
    );
  });

  test("is the wire JSON, with systemMessage only when it is set", () => {
    expect(opencodeHarness.writeOutput({ result: { context: "Note A" }, input })).toBe(
      '{"v":1,"context":"Note A"}',
    );
    expect(
      opencodeHarness.writeOutput({ result: { context: "", systemMessage: "Setup" }, input }),
    ).toBe('{"v":1,"context":"","systemMessage":"Setup"}');
  });

  test("names zambil's own hook events and no others", () => {
    expect(opencodeHarness.zambilNameOf("prompt")).toBe("prompt");
    expect(opencodeHarness.zambilNameOf("stop")).toBeUndefined();
  });

  test("connect, report and disconnect read and write zambil.json through the harness", () => {
    const command = "zambil hook --harness opencode";
    const connected = opencodeHarness.connect(
      { other: true },
      { hooks: ["prompt", "session-start"], command },
    );
    expect(connected).toEqual({
      ok: true,
      value: { other: true, hooks: { prompt: [command], "session-start": [command] } },
    });
    expect(opencodeHarness.report({ hooks: { prompt: [command] } })).toEqual({
      ok: true,
      value: { prompt: [command] },
    });
    expect(opencodeHarness.disconnect({ other: true, hooks: { prompt: [command] } })).toEqual({
      ok: true,
      value: { other: true, hooks: {} },
    });
    expect(opencodeHarness.report({ hooks: "prompt" })).toEqual({
      ok: false,
      error: "its `hooks` value is not an object",
    });
  });
});
