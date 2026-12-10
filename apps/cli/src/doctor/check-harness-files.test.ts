import { describe, expect, test } from "vite-plus/test";
import { mkdtempSync, symlinkSync } from "node:fs";
import { freeBackupName } from "./free-backup-name.ts";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { unsafeExists } from "./check-harness-files.ts";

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
