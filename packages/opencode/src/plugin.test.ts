import { describe, expect, test } from "vite-plus/test";
import { isZambilPlugin, opencodePlugin, ZAMBIL_PLUGIN_MARKER } from "./plugin.ts";

const plugin = opencodePlugin({ settingsPath: "/x/zambil.json" });

describe("the OpenCode plugin", () => {
  test("starts with the marker and names the settings file as a JSON string", () => {
    expect(plugin.split("\n")[0]).toBe(ZAMBIL_PLUGIN_MARKER);
    expect(plugin.split("\n").filter((line) => line.startsWith("const SETTINGS_PATH"))).toEqual([
      'const SETTINGS_PATH = "/x/zambil.json";',
    ]);
  });

  test("imports only Node built-ins", () => {
    const imports = plugin.split("\n").filter((line) => /^import\b/.test(line));
    expect(imports).toEqual([
      'import { spawn } from "node:child_process";',
      'import { existsSync, readFileSync } from "node:fs";',
    ]);
  });

  test("is recognised by its first line only", () => {
    expect(isZambilPlugin(plugin)).toBe(true);
    expect(isZambilPlugin(`${ZAMBIL_PLUGIN_MARKER}x\n`)).toBe(false);
    expect(isZambilPlugin("export const user = 1;\n")).toBe(false);
    expect(isZambilPlugin("")).toBe(false);
  });
});
