import { describe, expect, test } from "vite-plus/test";
import { piExtension } from "./extension.ts";
import { piHarness } from "./harness.ts";

const input = { kind: "prompt", hook: "prompt", prompt: "hi" } as const;

describe("the Pi output", () => {
  test("is empty when there is nothing to say", () => {
    expect(piHarness.writeOutput({ result: { context: "" }, input })).toBe("");
  });

  test("is the wire JSON, with systemMessage only when it is set", () => {
    expect(piHarness.writeOutput({ result: { context: "Note A" }, input })).toBe(
      '{"v":1,"context":"Note A"}',
    );
  });

  test("names zambil's own hook events and no others", () => {
    expect(piHarness.zambilNameOf("prompt")).toBe("prompt");
    expect(piHarness.zambilNameOf("stop")).toBeUndefined();
  });

  test("connect, report and disconnect read and write zambil.json through the harness", () => {
    const command = "zambil hook --harness pi";
    expect(
      piHarness.connect({ other: true }, { hooks: ["prompt", "session-start"], command }),
    ).toEqual({
      ok: true,
      value: { other: true, hooks: { prompt: [command], "session-start": [command] } },
    });
    expect(piHarness.report({ hooks: "prompt" })).toEqual({
      ok: false,
      error: "its `hooks` value is not an object",
    });
  });

  test("disconnect removes only zambil's hook commands", () => {
    const command = "zambil hook --harness pi";
    expect(
      piHarness.disconnect({ other: true, hooks: { prompt: [command, "echo mine"] } }),
    ).toEqual({ ok: true, value: { other: true, hooks: { prompt: ["echo mine"] } } });
  });
});

describe("the Pi files", () => {
  test("live in the Pi agent folder, or in PI_CODING_AGENT_DIR", () => {
    const environment = { home: "/home/u", variables: {} };
    expect(piHarness.settingsPath(environment)).toBe("/home/u/.pi/agent/zambil.json");
    const variables = { PI_CODING_AGENT_DIR: "/pi" };
    expect(piHarness.settingsPath({ ...environment, variables })).toBe("/pi/zambil.json");
  });

  test("hold the extension, which reads the zambil.json beside it", () => {
    const environment = { home: "/home/u", variables: {} };
    const files = piHarness.files(environment);
    expect(files).toEqual([
      {
        noun: "extension",
        path: "/home/u/.pi/agent/extensions/zambil.ts",
        text: piExtension({ settingsPath: "/home/u/.pi/agent/zambil.json" }),
        isZambils: expect.any(Function),
      },
    ]);
    const [extension] = files;
    expect([
      extension?.isZambils(extension.text),
      extension?.isZambils("export default {};\n"),
    ]).toEqual([true, false]);
    expect(piHarness.oldFiles(environment)).toEqual([]);
  });
});
