import { describe, expect, test } from "vite-plus/test";
import { opencodeHarness } from "./harness.ts";
import { opencodePlugin } from "./plugin.ts";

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

  test("reads the plugin input, and names the OpenCode install command when the wire version differs", () => {
    expect(
      opencodeHarness.readInput(JSON.stringify({ v: 1, hook: "prompt", prompt: "hi" })),
    ).toEqual({
      ok: true,
      value: { input: { kind: "prompt", hook: "prompt", prompt: "hi" } },
    });
    expect(
      opencodeHarness.readInput(JSON.stringify({ v: 2, hook: "prompt", prompt: "hi" })),
    ).toEqual({
      ok: false,
      error:
        "the plugin sends wire version 2, and this zambil reads 1. Run zambil install --harness opencode.",
    });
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

describe("the OpenCode files", () => {
  const environment = { home: "/home/u", variables: {} };

  test("live in the OpenCode config folder, or in OPENCODE_CONFIG_DIR", () => {
    expect(opencodeHarness.settingsPath(environment)).toBe("/home/u/.config/opencode/zambil.json");
    expect(opencodeHarness.settingsPath({ ...environment, configHome: "/xdg" })).toBe(
      "/xdg/opencode/zambil.json",
    );
    const variables = { OPENCODE_CONFIG_DIR: "/oc" };
    expect(opencodeHarness.settingsPath({ ...environment, variables })).toBe("/oc/zambil.json");
  });

  test("hold the plugin, which reads the zambil.json beside it", () => {
    const files = opencodeHarness.files(environment);
    expect(files).toEqual([
      {
        noun: "plugin",
        path: "/home/u/.config/opencode/plugins/zambil.ts",
        text: opencodePlugin({ settingsPath: "/home/u/.config/opencode/zambil.json" }),
        isZambils: expect.any(Function),
      },
    ]);
    const [plugin] = files;
    const ours = plugin?.isZambils(plugin.text);
    expect([ours, plugin?.isZambils("export default {};\n")]).toEqual([true, false]);
    expect(opencodeHarness.oldFiles(environment)).toEqual([]);
  });
});
