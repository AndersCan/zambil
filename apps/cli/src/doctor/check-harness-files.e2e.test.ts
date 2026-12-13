import { describe, expect, test } from "vite-plus/test";
import { mkdtempSync, symlinkSync } from "node:fs";
import { freeBackupName } from "./free-backup-name.ts";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { harnessFileProblems, unsafeExists } from "./check-harness-files.ts";
import { opencodeHarness } from "@zambil/opencode/harness";
import { piHarness } from "@zambil/pi/harness";
import type { CliConfig } from "../config.ts";

describe("unsafeExists", () => {
  test("keeps a backup name held by a dangling symlink", () => {
    const folder = mkdtempSync(join(tmpdir(), "zambil-backup-"));
    const link = join(folder, "zambil.js.mine");
    symlinkSync(join(folder, "gone-target"), link);
    expect(unsafeExists(link)).toBe(true);
  });

  test("skips a dangling symlink when it picks the backup name", () => {
    const folder = mkdtempSync(join(tmpdir(), "zambil-backup-"));
    symlinkSync(join(folder, "gone-target"), join(folder, "zambil.js.mine"));
    expect(freeBackupName(join(folder, "zambil.js"), { exists: unsafeExists })).toBe(
      join(folder, "zambil.js.mine.1"),
    );
  });
});

describe("harnessFileProblems", () => {
  test("marks a missing OpenCode plugin, so the hook summary can say it cannot run", async () => {
    const config: CliConfig = {
      environment: { home: "/nonexistent-zambil-home", workingFolder: "/" },
    };
    const result = await harnessFileProblems(opencodeHarness, { config });
    expect(result.problems.length).toBeGreaterThan(0);
    expect(result.missingNoun).toBe("plugin");
  });

  test("names the Pi extension as the missing file, so the hook summary says the extension cannot run", async () => {
    const config: CliConfig = {
      environment: { home: "/nonexistent-zambil-home", workingFolder: "/" },
    };
    const result = await harnessFileProblems(piHarness, { config });
    expect(result.missingNoun).toBe("extension");
  });
});
