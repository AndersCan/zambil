import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { describe, expect, onTestFinished, test } from "vite-plus/test";
import { config } from "./config.ts";
import { isRequiredOpenCode } from "./opencode-version.ts";
import { join } from "node:path";
import { tmpdir } from "node:os";

/** A fake `opencode` program whose body is the given shell script. */
function fakeOpenCode(body: string): string {
  const dir = mkdtempSync(join(tmpdir(), "opencode-version-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const bin = join(dir, "opencode");
  writeFileSync(bin, `#!/bin/sh\n${body}\n`);
  chmodSync(bin, 0o755);
  return bin;
}

describe("isRequiredOpenCode", () => {
  test("refuses an OpenCode that reports another version", () => {
    expect(isRequiredOpenCode(fakeOpenCode("echo 0.0.1"))).toEqual(false);
  });

  test("accepts the OpenCode version that the tests need", () => {
    expect(isRequiredOpenCode(fakeOpenCode("echo 1.19.6"))).toEqual(true);
  });

  test("refuses an OpenCode that never answers --version", () => {
    expect(isRequiredOpenCode(fakeOpenCode("exec sleep 600"))).toEqual(false);
  }, 30_000);

  test("gives up on an OpenCode that traps SIGTERM and still hangs", () => {
    const started = Date.now();
    expect(isRequiredOpenCode(fakeOpenCode('trap "" TERM; exec sleep 20'))).toEqual(false);
    expect(Date.now() - started).toBeLessThan(10_000);
  }, 30_000);

  test.runIf(config.proofRequired)(
    "CI has the OpenCode version that the proof needs, so the proof cannot skip",
    () => {
      expect(isRequiredOpenCode(config.opencodeBin)).toEqual(true);
    },
  );
});
