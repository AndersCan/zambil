import { describe, expect, test } from "vite-plus/test";
import { freeBackupName } from "./free-backup-name.ts";

/** A file system of the names given, for the `exists` handler. */
function holding(...names: string[]): (candidate: string) => boolean {
  const taken = new Set(names);
  return (candidate) => taken.has(candidate);
}

describe("freeBackupName", () => {
  test("uses the plain backup name when nothing holds it", () => {
    expect(freeBackupName("/home/me/zambil.ts", { exists: holding() })).toBe(
      "/home/me/zambil.ts.mine",
    );
  });

  test("skips a backup that exists, and never overwrites it", () => {
    expect(
      freeBackupName("/home/me/zambil.ts", { exists: holding("/home/me/zambil.ts.mine") }),
    ).toBe("/home/me/zambil.ts.mine.1");
  });

  test("takes the first numbered name that is free", () => {
    const taken = holding("/home/me/zambil.ts.mine", "/home/me/zambil.ts.mine.1");
    expect(freeBackupName("/home/me/zambil.ts", { exists: taken })).toBe(
      "/home/me/zambil.ts.mine.2",
    );
  });
});
