import { describe, expect, test } from "vite-plus/test";
import { isZambilExtension, piExtension, ZAMBIL_EXTENSION_MARKER } from "./extension.ts";

const extension = piExtension({ settingsPath: "/x/zambil.json" });

describe("the Pi extension", () => {
  test("starts with the marker and names the settings file as a JSON string", () => {
    expect(extension.split("\n")[0]).toBe(ZAMBIL_EXTENSION_MARKER);
    expect(extension.split("\n").filter((line) => line.startsWith("const SETTINGS_PATH"))).toEqual([
      'const SETTINGS_PATH = "/x/zambil.json";',
    ]);
  });

  test("imports only Node built-ins", () => {
    const imports = extension.split("\n").filter((line) => /^import\b/.test(line));
    expect(imports).toEqual([
      'import { spawn } from "node:child_process";',
      'import { existsSync, readFileSync } from "node:fs";',
    ]);
  });

  test("shows the notes as a hidden message", () => {
    expect(extension.split("\n").filter((line) => line.includes("display"))).toEqual([
      '      return { message: { customType: "zambil", content, display: false } };',
    ]);
  });

  test("is recognised by its first line only", () => {
    expect(isZambilExtension(extension)).toBe(true);
    expect(isZambilExtension(`${ZAMBIL_EXTENSION_MARKER}x\n`)).toBe(false);
    expect(isZambilExtension("export default {};\n")).toBe(false);
    expect(isZambilExtension("")).toBe(false);
  });
});
