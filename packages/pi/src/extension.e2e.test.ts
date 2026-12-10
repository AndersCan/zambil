import { describe, expect, test } from "vite-plus/test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { piExtension } from "./extension.ts";
import { tmpdir } from "node:os";

describe("the Pi extension, run by Node", () => {
  test("parses as JavaScript", () => {
    const dir = mkdtempSync(join(tmpdir(), "zambil-pi-extension-"));
    const file = join(dir, "zambil.mjs");
    writeFileSync(file, piExtension({ settingsPath: "/x/zambil.json" }));
    expect(() => execFileSync(process.execPath, ["--check", file])).not.toThrow();
  });
});
