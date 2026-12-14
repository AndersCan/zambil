import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { unitTestsWithDiskUse } from "./unit-tests-with-disk-use.ts";
import { diskUse, isUnitTestPath } from "./unit-test-disk-use.ts";

const root = join(import.meta.dirname, "..", "..");

const allTestFiles = globSync("{apps,packages,scripts}/**/*.test.ts", {
  cwd: root,
  exclude: ["**/node_modules/**"],
});
const unitTestFiles = allTestFiles.filter((path) => isUnitTestPath(path));

const unitTestsOnDisk: string[] = [];
for (const path of unitTestFiles) {
  if (diskUse(readFileSync(join(root, path), "utf8")).length > 0) {
    unitTestsOnDisk.push(path);
  }
}
unitTestsOnDisk.sort();

test("every unit test that touches the disk is on the allowlist", () => {
  const unlisted = unitTestsOnDisk.filter((path) => !unitTestsWithDiskUse.includes(path));
  expect(
    unlisted,
    "These unit tests touch the disk. Pass a fake instead (see apps/cli/src/install/text-file.test.ts and @zambil/core/memory-repo-files), or name the file *.e2e.test.ts.",
  ).toEqual([]);
});

test("every allowlisted unit test still exists and still touches the disk", () => {
  const stale = unitTestsWithDiskUse.filter((path) => !unitTestsOnDisk.includes(path));
  expect(
    stale,
    "These files are on the allowlist but no longer touch the disk or no longer exist. Remove them from scripts/config/unit-tests-with-disk-use.ts.",
  ).toEqual([]);
});
