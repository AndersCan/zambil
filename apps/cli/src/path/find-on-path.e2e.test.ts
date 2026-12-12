import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vite-plus/test";
import { findOnPath } from "./find-on-path.ts";

function withFolder(run: (folder: string) => void): void {
  const folder = mkdtempSync(join(tmpdir(), "find-on-path-"));
  try {
    run(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

describe("findOnPath on the real disk", () => {
  test("returns the path of a file that the user can run", () => {
    withFolder((folder) => {
      const runnable = join(folder, "tool");
      writeFileSync(runnable, "#!/bin/sh\n");
      chmodSync(runnable, 0o755);

      expect(findOnPath("tool", { searchPath: [folder] })).toBe(runnable);
    });
  });

  test("returns undefined when the only file with that name is not executable", () => {
    withFolder((folder) => {
      const notRunnable = join(folder, "tool");
      writeFileSync(notRunnable, "#!/bin/sh\n");
      chmodSync(notRunnable, 0o644);

      expect(findOnPath("tool", { searchPath: [folder] })).toBeUndefined();
    });
  });

  test("returns undefined for a folder with that name", () => {
    withFolder((folder) => {
      mkdirSync(join(folder, "tool"));

      expect(findOnPath("tool", { searchPath: [folder] })).toBeUndefined();
    });
  });

  test("returns undefined when no folder has that name", () => {
    withFolder((folder) => {
      expect(findOnPath("tool", { searchPath: [folder] })).toBeUndefined();
    });
  });
});
