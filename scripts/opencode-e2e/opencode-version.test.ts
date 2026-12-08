import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { describe, expect, onTestFinished, test } from "vite-plus/test";
import { config } from "./config.ts";
import { isRequiredOpenCode } from "./opencode-version.ts";
import { join } from "node:path";
import { tmpdir } from "node:os";

/** A fake `opencode` program that prints `version` for `--version`. */
function fakeOpenCode(version: string): string {
  const dir = mkdtempSync(join(tmpdir(), "opencode-version-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const bin = join(dir, "opencode");
  writeFileSync(bin, `#!/bin/sh\necho ${version}\n`);
  chmodSync(bin, 0o755);
  return bin;
}

describe("isRequiredOpenCode", () => {
  test("refuses an OpenCode that reports another version", () => {
    expect(isRequiredOpenCode(fakeOpenCode("0.0.1"))).toEqual(false);
  });

  test("accepts the OpenCode version that the tests need", () => {
    expect(isRequiredOpenCode(fakeOpenCode("1.19.6"))).toEqual(true);
  });

  test.runIf(config.inCi)(
    "CI has the OpenCode version that the proof needs, so the proof cannot skip",
    () => {
      expect(isRequiredOpenCode(config.opencodeBin)).toEqual(true);
    },
  );
});
